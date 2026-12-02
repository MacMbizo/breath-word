// FR-303 Automated Passage Guide & Factbook (B4 §4.2 `study_refs` pack).
//
// Compiles weighted TSK cross-references (`cross_references`), literary genre (`books.literary_genre`),
// and Theographic Factbook entity dossiers (`factbook_entities` + `factbook_verse_links`).
// Per AGENTS.md rule 1, all SQL lives here in packages/core; UI apps never write raw SQL.

import type { ContentDbAdapter } from '../adapters';
import { formatCanonicalRange, fromCanonicalVerseId, toCanonicalVerseId } from '../domain/bbcccvvv';
import { formatStoryYears } from '../domain/story-years';
import type {
  CrossReference,
  FactbookDossier,
  FactbookEntity,
  FactbookEntityType,
  LinkedPassage,
  PassageGuide,
  StoryEra,
  StoryItem,
  StoryItemKind,
} from '../domain/types';
import { AppError } from '../errors/AppError';

const DEFAULT_STUDY_REFS_PACK = 'study_refs';
const SAFE_PACK_ID = /^[a-z][a-z0-9_]*$/;
/** The cross-reference lists as readers know them. */
const LINK_SOURCES: Readonly<Record<string, string>> = { OPENBIBLE: 'OpenBible.info', TSK: 'Treasury of Scripture Knowledge' };

interface CrossRefRow {
  id: number;
  from_verse_id: number;
  to_start_verse_id: number;
  to_end_verse_id: number;
  votes: number;
  source: string;
}

interface EntityRow {
  entity_id: string;
  entity_type: string;
  name: string;
  aliases_json: string;
  summary: string;
  latitude: number | null;
  longitude: number | null;
  era_label: string | null;
  metadata_json: string;
}

interface StoryRow {
  item_id: number;
  era_id: string;
  title: string;
  kind: string;
  start_verse_id: number;
  end_verse_id: number;
  start_year: number | null;
  end_year: number | null;
  date_basis: string | null;
  place_entity_id: string | null;
  place_name: string | null;
  placed_by: string | null;
  note: string | null;
}

export interface StudyRefsRepositoryOptions {
  readonly contentDb: ContentDbAdapter;
  readonly studyRefsPackId?: string;
}

export interface PassageGuideOptions {
  readonly translationPackId?: string;
  readonly crossRefLimit?: number;
}

export class StudyRefsRepository {
  private readonly contentDb: ContentDbAdapter;
  private readonly studyRefsPackId: string;

  constructor(options: StudyRefsRepositoryOptions) {
    this.contentDb = options.contentDb;
    this.studyRefsPackId = options.studyRefsPackId ?? DEFAULT_STUDY_REFS_PACK;
  }

  /** True if `study_refs` is currently attached. */
  async isAvailable(): Promise<boolean> {
    const attached = await this.contentDb.getAttachedPacks();
    return attached.includes(this.studyRefsPackId);
  }

  /**
   * FR-508 — The story's eras in order, each with the span of its narrative (a prophet's long ministry
   * would stretch the Kings past the fall of Jerusalem); empty when the pack is absent or older than the
   * story (1.0.0).
   */
  async getStoryEras(): Promise<StoryEra[]> {
    if (!(await this.hasStory())) return [];
    const pack = this.studyRefsPackId;
    const { rows } = await this.contentDb.query<{
      era_id: string;
      title: string;
      short_title: string;
      start_year: number | null;
      end_year: number | null;
    }>(
      `SELECT e.era_id, e.title, e.short_title, MIN(s.start_year) AS start_year, MAX(s.end_year) AS end_year
         FROM ${pack}.story_eras e
         LEFT JOIN ${pack}.story_sequence s ON s.era_id = e.era_id AND s.kind = 'STORY'
        GROUP BY e.era_id
        ORDER BY e.sort_order ASC`,
      [],
    );
    return rows.map((row) => ({
      eraId: row.era_id,
      title: row.title,
      shortTitle: row.short_title,
      years: row.start_year === null || row.end_year === null ? null : formatStoryYears(row.start_year, row.end_year),
    }));
  }

  /** FR-508 — One era's passages in the order they happened. */
  async getStoryItems(eraId: string): Promise<StoryItem[]> {
    if (!(await this.hasStory())) return [];
    const pack = this.studyRefsPackId;
    const { rows } = await this.contentDb.query<StoryRow>(
      `SELECT s.*, p.name AS place_name
         FROM ${pack}.story_sequence s
         LEFT JOIN ${pack}.factbook_entities p ON p.entity_id = s.place_entity_id
        WHERE s.era_id = ?
        ORDER BY s.item_id ASC`,
      [eraId],
    );
    return rows.map(mapStoryRow);
  }

  /** FR-508 — The first passage of the story with verses of this chapter, or `null`. */
  async findStoryItem(bookNumber: number, chapter: number): Promise<{ eraId: string; itemId: number } | null> {
    if (!(await this.hasStory())) return null;
    const first = toCanonicalVerseId({ book: bookNumber, chapter, verse: 1 });
    const { rows } = await this.contentDb.query<{ era_id: string; item_id: number }>(
      `SELECT era_id, item_id FROM ${this.studyRefsPackId}.story_sequence
        WHERE start_verse_id <= ? AND end_verse_id >= ?
        ORDER BY start_verse_id ASC LIMIT 1`,
      [first + 998, first],
    );
    const row = rows[0];
    return row === undefined ? null : { eraId: row.era_id, itemId: row.item_id };
  }

  private async hasStory(): Promise<boolean> {
    if (!(await this.isAvailable())) return false;
    const pack = await this.requirePack(this.studyRefsPackId);
    const { rows } = await this.contentDb.query<{ name: string }>(
      `SELECT name FROM ${pack}.sqlite_master WHERE type = 'table' AND name = 'story_sequence'`,
      [],
    );
    return rows.length > 0;
  }

  /** FR-303 — Weighted TSK cross-references for a verse or passage range, ordered by `votes DESC`. */
  async getCrossReferences(
    startVerseId: number,
    endVerseId: number = startVerseId,
    limit = 30,
  ): Promise<CrossReference[]> {
    const pack = await this.requirePack(this.studyRefsPackId);
    const boundedLimit = Math.max(1, Math.min(200, limit));
    const { rows } = await this.contentDb.query<CrossRefRow>(
      `SELECT id, from_verse_id, to_start_verse_id, to_end_verse_id, votes, source
         FROM ${pack}.cross_references
        WHERE from_verse_id >= ? AND from_verse_id <= ?
        ORDER BY votes DESC, id ASC
        LIMIT ?`,
      [startVerseId, endVerseId, boundedLimit],
    );
    return rows.map(mapCrossRefRow);
  }

  /**
   * FR-507 — The passages linked to this one, strongest first, each once. Links the source's readers
   * voted down are left out, and so are links back into the passage itself.
   */
  async getLinkedPassages(startVerseId: number, endVerseId: number, limit: number): Promise<LinkedPassage[]> {
    const pack = await this.requirePack(this.studyRefsPackId);
    const { rows } = await this.contentDb.query<Pick<CrossRefRow, 'to_start_verse_id' | 'to_end_verse_id' | 'votes' | 'source'>>(
      `SELECT to_start_verse_id, to_end_verse_id, MAX(votes) AS votes, source
         FROM ${pack}.cross_references
        WHERE from_verse_id BETWEEN ? AND ? AND votes > 0
          AND NOT (to_start_verse_id <= ? AND to_end_verse_id >= ?)
        GROUP BY to_start_verse_id, to_end_verse_id
        ORDER BY MAX(votes) DESC, MIN(id) ASC
        LIMIT ?`,
      [startVerseId, endVerseId, endVerseId, startVerseId, limit],
    );
    return rows.map((row) => ({
      startVerseId: row.to_start_verse_id,
      endVerseId: row.to_end_verse_id,
      passageReference: formatCanonicalRange(row.to_start_verse_id, row.to_end_verse_id),
      votes: row.votes,
      sourceName: LINK_SOURCES[row.source] ?? row.source,
    }));
  }

  /** FR-303 — Entities linked to a single verse or passage range. */
  async getEntitiesForPassage(
    startVerseId: number,
    endVerseId: number = startVerseId,
  ): Promise<FactbookEntity[]> {
    const pack = await this.requirePack(this.studyRefsPackId);
    const { rows } = await this.contentDb.query<EntityRow>(
      `SELECT DISTINCT e.entity_id, e.entity_type, e.name, e.aliases_json, e.summary,
              e.latitude, e.longitude, e.era_label, e.metadata_json
         FROM ${pack}.factbook_entities e
         JOIN ${pack}.factbook_verse_links l ON l.entity_id = e.entity_id
        WHERE l.canonical_verse_id >= ? AND l.canonical_verse_id <= ?
        ORDER BY e.entity_type ASC, e.name ASC`,
      [startVerseId, endVerseId],
    );
    return rows.map(mapEntityRow);
  }

  /** FR-303 — Search Factbook entities by name or alias (offline). */
  async searchEntities(
    query: string,
    entityType?: FactbookEntityType,
    limit = 25,
  ): Promise<FactbookEntity[]> {
    const pack = await this.requirePack(this.studyRefsPackId);
    const trimmed = query.trim();
    const boundedLimit = Math.max(1, Math.min(100, limit));

    const clauses: string[] = [];
    const params: unknown[] = [];

    if (trimmed.length > 0) {
      const pattern = `%${trimmed}%`;
      clauses.push('(name LIKE ? COLLATE NOCASE OR aliases_json LIKE ? COLLATE NOCASE)');
      params.push(pattern, pattern);
    }
    if (entityType !== undefined) {
      clauses.push('entity_type = ?');
      params.push(entityType);
    }

    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    params.push(boundedLimit);

    const { rows } = await this.contentDb.query<EntityRow>(
      `SELECT entity_id, entity_type, name, aliases_json, summary,
              latitude, longitude, era_label, metadata_json
         FROM ${pack}.factbook_entities
        ${where}
        ORDER BY name ASC
        LIMIT ?`,
      params,
    );
    return rows.map(mapEntityRow);
  }

  /** FR-303 — Load a complete Factbook dossier (metadata, coordinates, era, all verse links). */
  async getFactbookDossier(entityId: string): Promise<FactbookDossier | null> {
    const pack = await this.requirePack(this.studyRefsPackId);
    const { rows } = await this.contentDb.query<EntityRow>(
      `SELECT entity_id, entity_type, name, aliases_json, summary,
              latitude, longitude, era_label, metadata_json
         FROM ${pack}.factbook_entities
        WHERE entity_id = ?
        LIMIT 1`,
      [entityId],
    );
    if (rows[0] === undefined) return null;

    const { rows: linkRows } = await this.contentDb.query<{ canonical_verse_id: number }>(
      `SELECT canonical_verse_id
         FROM ${pack}.factbook_verse_links
        WHERE entity_id = ?
        ORDER BY canonical_verse_id ASC`,
      [entityId],
    );
    const verseIds = linkRows.map((r) => r.canonical_verse_id);
    return {
      entity: mapEntityRow(rows[0]),
      verseIds,
      references: verseIds.map((id) => formatCanonicalRange(id, id)),
    };
  }

  /**
   * FR-303 — Automated Passage Guide for a verse or passage range:
   * compiles weighted TSK cross-references, literary genre, and Factbook entities.
   */
  async getPassageGuide(
    startVerseId: number,
    endVerseId: number = startVerseId,
    options: PassageGuideOptions = {},
  ): Promise<PassageGuide> {
    const bookNumber = fromCanonicalVerseId(startVerseId).book;
    const [crossReferences, entities, literaryGenre] = await Promise.all([
      this.getCrossReferences(startVerseId, endVerseId, options.crossRefLimit ?? 25),
      this.getEntitiesForPassage(startVerseId, endVerseId),
      this.lookupLiteraryGenre(options.translationPackId, bookNumber),
    ]);

    return {
      startVerseId,
      endVerseId,
      passageReference: formatCanonicalRange(startVerseId, endVerseId),
      bookNumber,
      ...(literaryGenre !== undefined ? { literaryGenre } : {}),
      crossReferences,
      entities,
    };
  }

  private async lookupLiteraryGenre(
    translationPackId: string | undefined,
    bookNumber: number,
  ): Promise<string | undefined> {
    if (translationPackId === undefined || !SAFE_PACK_ID.test(translationPackId)) return undefined;
    const attached = await this.contentDb.getAttachedPacks();
    if (!attached.includes(translationPackId)) return undefined;
    const { rows } = await this.contentDb.query<{ literary_genre: string }>(
      `SELECT literary_genre FROM ${translationPackId}.books WHERE book_number = ? LIMIT 1`,
      [bookNumber],
    );
    return rows[0]?.literary_genre;
  }

  private async requirePack(packId: string): Promise<string> {
    if (!SAFE_PACK_ID.test(packId)) {
      throw new AppError({
        code: 'DB_CONTENT_PACK_NOT_ATTACHED',
        domain: 'DB',
        retryPolicy: 'USER_ACTION',
        userMessage: 'Download the Study References pack from Library to open Passage Guide and Factbook.',
        internalDetail: `Invalid pack identifier "${packId}".`,
      });
    }
    const attached = await this.contentDb.getAttachedPacks();
    if (!attached.includes(packId)) {
      throw new AppError({
        code: 'DB_CONTENT_PACK_NOT_ATTACHED',
        domain: 'DB',
        retryPolicy: 'USER_ACTION',
        userMessage: 'Download the Study References pack from Library to open Passage Guide and Factbook.',
        internalDetail: `Content pack "${packId}" is not attached.`,
      });
    }
    return packId;
  }
}

function mapCrossRefRow(row: CrossRefRow): CrossReference {
  return {
    id: row.id,
    fromVerseId: row.from_verse_id,
    toStartVerseId: row.to_start_verse_id,
    toEndVerseId: row.to_end_verse_id,
    passageReference: formatCanonicalRange(row.to_start_verse_id, row.to_end_verse_id),
    votes: row.votes,
    source: row.source,
  };
}

function mapStoryRow(row: StoryRow): StoryItem {
  return {
    itemId: row.item_id,
    eraId: row.era_id,
    title: row.title,
    kind: row.kind as StoryItemKind,
    startVerseId: row.start_verse_id,
    endVerseId: row.end_verse_id,
    passageReference: formatCanonicalRange(row.start_verse_id, row.end_verse_id),
    years: row.start_year === null ? null : formatStoryYears(row.start_year, row.end_year ?? row.start_year),
    dateBasis: row.date_basis,
    place: row.place_entity_id === null || row.place_name === null ? null : { entityId: row.place_entity_id, name: row.place_name },
    placedBy: row.placed_by,
    note: row.note,
  };
}

function mapEntityRow(row: EntityRow): FactbookEntity {
  return {
    entityId: row.entity_id,
    entityType: row.entity_type as FactbookEntityType,
    name: row.name,
    aliases: parseStringArray(row.aliases_json),
    summary: row.summary,
    ...(row.latitude !== null ? { latitude: row.latitude } : {}),
    ...(row.longitude !== null ? { longitude: row.longitude } : {}),
    ...(row.era_label !== null ? { eraLabel: row.era_label } : {}),
    metadata: parseRecord(row.metadata_json),
  };
}

function parseStringArray(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function parseRecord(raw: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(raw);
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}
