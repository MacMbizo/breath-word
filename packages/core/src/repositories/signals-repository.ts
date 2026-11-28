// Scripture Signals (A2 §4.5 FR-501–FR-505; B4 §4.2 `study_signals` pack, pack type 5).
//
// Reads the curated, attributed signals: marks for a chapter (FR-501), the card for a verse with
// its source credit (FR-501/504), the source's own headings and circumstances (FR-503), named
// collections (FR-502) and the daily promise (FR-505). Per AGENTS.md rule 1, all SQL lives here.

import type { ContentDbAdapter } from '../adapters';
import { chapterVerseRange, formatCanonicalRange } from '../domain/bbcccvvv';
import type {
  DailyPromise,
  SignalCard,
  SignalCategory,
  SignalCollection,
  SignalCollectionItem,
  SignalCondition,
  SignalHeading,
  SignalSourceInfo,
  VerseSignal,
} from '../domain/types';
import { AppError } from '../errors/AppError';

const DEFAULT_SIGNALS_PACK = 'study_signals';
const SAFE_PACK_ID = /^[a-z][a-z0-9_]*$/;

interface SignalRow {
  signal_id: number;
  category: string;
  start_verse_id: number;
  end_verse_id: number;
  source_id: string;
  heading_id: string | null;
  heading_title: string | null;
  entry_seq: number;
}

interface SourceRow {
  source_id: string;
  title: string;
  compiler: string;
  attribution_text: string;
  source_url: string | null;
}

interface HeadingRow {
  heading_id: string;
  source_id: string;
  parent_id: string | null;
  title: string;
  sort_order: number;
  circumstance: string | null;
}

const SIGNAL_COLUMNS = `v.signal_id, v.category, v.start_verse_id, v.end_verse_id, v.source_id, v.heading_id,
              h.title AS heading_title, v.entry_seq`;

export interface SignalsRepositoryOptions {
  readonly contentDb: ContentDbAdapter;
  readonly signalsPackId?: string;
}

export class SignalsRepository {
  private readonly contentDb: ContentDbAdapter;
  private readonly signalsPackId: string;

  constructor(options: SignalsRepositoryOptions) {
    this.contentDb = options.contentDb;
    this.signalsPackId = options.signalsPackId ?? DEFAULT_SIGNALS_PACK;
  }

  /** True if the signals pack is attached. */
  async isAvailable(): Promise<boolean> {
    const attached = await this.contentDb.getAttachedPacks();
    return attached.includes(this.signalsPackId);
  }

  /** FR-501 — every signal that touches a chapter (ranges that start earlier or end later included). */
  async getChapterSignals(book: number, chapter: number): Promise<VerseSignal[]> {
    const pack = await this.requirePack();
    const { start, end } = chapterVerseRange(book, chapter);
    const { rows } = await this.contentDb.query<SignalRow>(
      `SELECT ${SIGNAL_COLUMNS}
         FROM ${pack}.verse_signals v
         LEFT JOIN ${pack}.signal_headings h ON h.heading_id = v.heading_id
        WHERE v.start_verse_id <= ? AND v.end_verse_id >= ?
        ORDER BY v.start_verse_id ASC, v.signal_id ASC`,
      [end, start],
    );
    return rows.map(mapSignalRow);
  }

  /** FR-501/FR-504 — the cards for one verse: each mark with its heading path, credit and conditions. */
  async getSignalCards(verseId: number, translationCode?: string): Promise<SignalCard[]> {
    const pack = await this.requirePack();
    const { rows } = await this.contentDb.query<SignalRow>(
      `SELECT ${SIGNAL_COLUMNS}
         FROM ${pack}.verse_signals v
         LEFT JOIN ${pack}.signal_headings h ON h.heading_id = v.heading_id
        WHERE v.start_verse_id <= ? AND v.end_verse_id >= ?
        ORDER BY CASE v.category WHEN 'PROMISE' THEN 0 WHEN 'COMMAND' THEN 1 WHEN 'WARNING' THEN 2 ELSE 3 END,
                 (v.end_verse_id - v.start_verse_id) ASC, v.signal_id ASC`,
      [verseId, verseId],
    );
    if (rows.length === 0) return [];

    const sources = await this.getSources();
    const headings = await this.headingIndex(pack);
    const cards: SignalCard[] = [];
    for (const row of rows) {
      const source = sources.get(row.source_id);
      if (source === undefined) continue; // A pack without the credit row never shows the mark.
      cards.push({
        ...mapSignalRow(row),
        headingPath: headingPath(row.heading_id, headings),
        source,
        conditions: await this.getConditions(pack, row.signal_id, translationCode),
      });
    }
    return cards;
  }

  /** Every source in the pack with the credit its cards must show. */
  async getSources(): Promise<Map<string, SignalSourceInfo>> {
    const pack = await this.requirePack();
    const { rows } = await this.contentDb.query<SourceRow>(
      `SELECT source_id, title, compiler, attribution_text, source_url FROM ${pack}.signal_sources ORDER BY source_id`,
    );
    return new Map(rows.map((row) => [row.source_id, mapSourceRow(row)]));
  }

  /** A source's outline, top level first, children by `sort_order` (browse view, FR-503). */
  async getHeadings(sourceId: string, parentId: string | null = null): Promise<SignalHeading[]> {
    const pack = await this.requirePack();
    const { rows } = await this.contentDb.query<HeadingRow>(
      `SELECT heading_id, source_id, parent_id, title, sort_order, circumstance
         FROM ${pack}.signal_headings
        WHERE source_id = ? AND ${parentId === null ? 'parent_id IS NULL' : 'parent_id = ?'}
        ORDER BY sort_order ASC`,
      parentId === null ? [sourceId] : [sourceId, parentId],
    );
    return rows.map(mapHeadingRow);
  }

  /** FR-503 — headings mapped to a circumstance chip ("AFRAID", …), in source order. */
  async getCircumstanceHeadings(circumstance?: string): Promise<SignalHeading[]> {
    const pack = await this.requirePack();
    const { rows } = await this.contentDb.query<HeadingRow>(
      `SELECT heading_id, source_id, parent_id, title, sort_order, circumstance
         FROM ${pack}.signal_headings
        WHERE circumstance IS NOT NULL ${circumstance === undefined ? '' : 'AND circumstance = ?'}
        ORDER BY circumstance ASC, heading_id ASC`,
      circumstance === undefined ? [] : [circumstance],
    );
    return rows.map(mapHeadingRow);
  }

  /** The signals listed under a heading and all its sub-headings, in the source's order. */
  async getHeadingSignals(headingId: string, category?: SignalCategory): Promise<VerseSignal[]> {
    const pack = await this.requirePack();
    const params: unknown[] = [headingId, `${headingId}.%`];
    if (category !== undefined) params.push(category);
    const { rows } = await this.contentDb.query<SignalRow>(
      `SELECT ${SIGNAL_COLUMNS}
         FROM ${pack}.verse_signals v
         LEFT JOIN ${pack}.signal_headings h ON h.heading_id = v.heading_id
        WHERE (v.heading_id = ? OR v.heading_id LIKE ?) ${category === undefined ? '' : 'AND v.category = ?'}
        ORDER BY v.entry_seq ASC, v.start_verse_id ASC`,
      params,
    );
    return rows.map(mapSignalRow);
  }

  /** FR-502 — book-wide signals of one category ("Promises in Romans"), in canonical order. */
  async getBookSignals(book: number, category: SignalCategory): Promise<VerseSignal[]> {
    const pack = await this.requirePack();
    const start = book * 1_000_000;
    const end = start + 999_999;
    const { rows } = await this.contentDb.query<SignalRow>(
      `SELECT ${SIGNAL_COLUMNS}
         FROM ${pack}.verse_signals v
         LEFT JOIN ${pack}.signal_headings h ON h.heading_id = v.heading_id
        WHERE v.category = ? AND v.start_verse_id <= ? AND v.end_verse_id >= ?
        ORDER BY v.start_verse_id ASC, v.signal_id ASC`,
      [category, end, start],
    );
    return rows.map(mapSignalRow);
  }

  /** FR-502 — named collections (Beatitudes, Ten Commandments, the 613 …). */
  async getCollections(): Promise<SignalCollection[]> {
    const pack = await this.requirePack();
    const { rows } = await this.contentDb.query<{ collection_id: string; title: string; source_id: string; n: number }>(
      `SELECT c.collection_id, c.title, c.source_id, COUNT(i.seq) AS n
         FROM ${pack}.signal_collections c
         LEFT JOIN ${pack}.signal_collection_items i ON i.collection_id = c.collection_id
        GROUP BY c.collection_id
        ORDER BY c.sort_order ASC`,
    );
    return rows.map((row) => ({ collectionId: row.collection_id, title: row.title, sourceId: row.source_id, itemCount: row.n }));
  }

  async getCollectionItems(collectionId: string): Promise<SignalCollectionItem[]> {
    const pack = await this.requirePack();
    const { rows } = await this.contentDb.query<{ seq: number; start_verse_id: number; end_verse_id: number; label: string | null }>(
      `SELECT seq, start_verse_id, end_verse_id, label
         FROM ${pack}.signal_collection_items
        WHERE collection_id = ?
        ORDER BY seq ASC`,
      [collectionId],
    );
    return rows.map((row) => ({
      seq: row.seq,
      startVerseId: row.start_verse_id,
      endVerseId: row.end_verse_id,
      passageReference: formatCanonicalRange(row.start_verse_id, row.end_verse_id),
      label: row.label,
    }));
  }

  /** FR-505 — the promise for a calendar day; 29 February falls back to 28 February if absent. */
  async getDailyPromise(month: number, day: number): Promise<DailyPromise | null> {
    const pack = await this.requirePack();
    const sources = await this.getSources();
    const find = async (m: number, d: number) =>
      (
        await this.contentDb.query<{
          source_id: string;
          month: number;
          day: number;
          title: string;
          start_verse_id: number;
          end_verse_id: number;
          reflection: string;
        }>(
          `SELECT source_id, month, day, title, start_verse_id, end_verse_id, reflection
             FROM ${pack}.daily_promises WHERE month = ? AND day = ?
            ORDER BY source_id ASC LIMIT 1`,
          [m, d],
        )
      ).rows[0];
    const row = (await find(month, day)) ?? (month === 2 && day === 29 ? await find(2, 28) : undefined);
    const source = row === undefined ? undefined : sources.get(row.source_id);
    if (row === undefined || source === undefined) return null;
    return {
      month: row.month,
      day: row.day,
      title: row.title,
      startVerseId: row.start_verse_id,
      endVerseId: row.end_verse_id,
      passageReference: formatCanonicalRange(row.start_verse_id, row.end_verse_id),
      reflection: row.reflection,
      source,
    };
  }

  private async getConditions(pack: string, signalId: number, translationCode?: string): Promise<SignalCondition[]> {
    const { rows } = await this.contentDb.query<{
      translation_code: string;
      condition_verse_id: number;
      condition_end_char: number;
      rule: string;
    }>(
      `SELECT translation_code, condition_verse_id, condition_end_char, rule
         FROM ${pack}.signal_conditions
        WHERE signal_id = ? ${translationCode === undefined ? '' : 'AND translation_code = ?'}
        ORDER BY translation_code ASC`,
      translationCode === undefined ? [signalId] : [signalId, translationCode],
    );
    return rows.map((row) => ({
      translationCode: row.translation_code,
      conditionVerseId: row.condition_verse_id,
      conditionEndChar: row.condition_end_char,
      rule: row.rule,
    }));
  }

  private async headingIndex(pack: string): Promise<Map<string, HeadingRow>> {
    const { rows } = await this.contentDb.query<HeadingRow>(
      `SELECT heading_id, source_id, parent_id, title, sort_order, circumstance FROM ${pack}.signal_headings`,
    );
    return new Map(rows.map((row) => [row.heading_id, row]));
  }

  private async requirePack(): Promise<string> {
    const packId = this.signalsPackId;
    if (!SAFE_PACK_ID.test(packId)) {
      throw new AppError({
        code: 'DB_CONTENT_PACK_NOT_ATTACHED',
        domain: 'DB',
        retryPolicy: 'NONE',
        userMessage: 'This study content is unavailable.',
        internalDetail: `Unsafe pack id "${packId}".`,
      });
    }
    const attached = await this.contentDb.getAttachedPacks();
    if (!attached.includes(packId)) {
      throw new AppError({
        code: 'DB_CONTENT_PACK_NOT_ATTACHED',
        domain: 'DB',
        retryPolicy: 'USER_ACTION',
        userMessage: 'Download the Scripture Signals pack from Library to see promises, commands and warnings.',
        internalDetail: `Content pack "${packId}" is not attached.`,
      });
    }
    return packId;
  }
}

function mapSignalRow(row: SignalRow): VerseSignal {
  return {
    signalId: row.signal_id,
    category: row.category as SignalCategory,
    startVerseId: row.start_verse_id,
    endVerseId: row.end_verse_id,
    passageReference: formatCanonicalRange(row.start_verse_id, row.end_verse_id),
    sourceId: row.source_id,
    headingId: row.heading_id,
    headingTitle: row.heading_title,
    entrySeq: row.entry_seq,
  };
}

function mapSourceRow(row: SourceRow): SignalSourceInfo {
  return {
    sourceId: row.source_id,
    title: row.title,
    compiler: row.compiler,
    attributionText: row.attribution_text,
    sourceUrl: row.source_url,
  };
}

function mapHeadingRow(row: HeadingRow): SignalHeading {
  return {
    headingId: row.heading_id,
    sourceId: row.source_id,
    parentId: row.parent_id,
    title: row.title,
    sortOrder: row.sort_order,
    circumstance: row.circumstance,
  };
}

function headingPath(headingId: string | null, index: Map<string, HeadingRow>): string[] {
  const path: string[] = [];
  const seen = new Set<string>();
  let current = headingId === null ? undefined : index.get(headingId);
  while (current !== undefined && !seen.has(current.heading_id)) {
    seen.add(current.heading_id);
    path.unshift(current.title);
    current = current.parent_id === null ? undefined : index.get(current.parent_id);
  }
  return path;
}
