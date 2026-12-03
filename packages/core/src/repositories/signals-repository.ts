// Scripture Signals (A2 §4.5 FR-501–FR-505; B4 §4.2 `study_signals` pack, pack type 5).
//
// Reads the curated, attributed signals: marks for a chapter (FR-501), the card for a verse with
// its source credit (FR-501/504), the source's own headings and circumstances (FR-503), named
// collections (FR-502) and the daily promise (FR-505). Per AGENTS.md rule 1, all SQL lives here.

import type { ContentDbAdapter } from '../adapters';
import { chapterVerseRange, formatCanonicalRange } from '../domain/bbcccvvv';
import type {
  CircumstancePromise,
  DailyPromise,
  PrayerCategory,
  SignalCircumstance,
  SignalCard,
  SignalCategory,
  SignalCollection,
  SignalCollectionItem,
  SignalContext,
  SignalHeading,
  SignalPart,
  SignalPartRole,
  SignalParty,
  SignalReach,
  SignalOpening,
  SignalReading,
  SignalSourceInfo,
  VerseSignal,
} from '../domain/types';
import { AppError } from '../errors/AppError';
import type { PromiseRange } from '../signals/kept-promises';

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

  /** FR-507 — what the curated sources call a passage they list as a whole. */
  async getPassageCategories(startVerseId: number, endVerseId: number): Promise<SignalCategory[]> {
    const pack = await this.requirePack();
    const { rows } = await this.contentDb.query<{ category: SignalCategory }>(
      `SELECT DISTINCT category FROM ${pack}.verse_signals
        WHERE start_verse_id <= ? AND end_verse_id >= ?
        ORDER BY CASE category WHEN 'PROMISE' THEN 0 WHEN 'COMMAND' THEN 1 WHEN 'WARNING' THEN 2 ELSE 3 END`,
      [startVerseId, endVerseId],
    );
    return rows.map((row) => row.category);
  }

  /** FR-501/FR-504 — the cards for one verse: each mark with its heading path, credit, parts, context and reading. */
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
    const tables = await this.packTables(pack);
    const cards: SignalCard[] = [];
    for (const row of rows) {
      const source = sources.get(row.source_id);
      if (source === undefined) continue; // A pack without the credit row never shows the mark.
      cards.push({
        ...mapSignalRow(row),
        headingPath: headingPath(row.heading_id, headings),
        source,
        parts: await this.getParts(pack, tables, row.signal_id, translationCode),
        context: tables.has('passage_contexts') ? await this.getContext(pack, row.start_verse_id) : null,
        reading: tables.has('signal_readings') ? await this.getReading(pack, row.start_verse_id, row.end_verse_id) : null,
        opening: tables.has('signal_openings') ? await this.getOpening(pack, row.start_verse_id, row.end_verse_id) : null,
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

  /**
   * FR-503 — the "Promises for when I'm…" choices with how many promises each holds. Packs before
   * 0.6.0 have no circumstance table and return none.
   */
  async getCircumstances(): Promise<SignalCircumstance[]> {
    const pack = await this.requirePack();
    const tables = await this.packTables(pack);
    if (!tables.has('signal_circumstances')) return [];
    const { rows } = await this.contentDb.query<{ code: string; label: string; pool_category: string; sort_order: number; n: number }>(
      `SELECT c.code, c.label, c.pool_category, c.sort_order,
              COUNT(DISTINCT v.start_verse_id || '-' || v.end_verse_id) AS n
         FROM ${pack}.signal_circumstances c
         LEFT JOIN ${pack}.signal_headings h ON h.circumstance = c.code
         LEFT JOIN ${pack}.verse_signals v ON v.heading_id = h.heading_id AND v.category = 'PROMISE' ${notOmitted(pack, tables)}
        GROUP BY c.code
        ORDER BY c.sort_order ASC`,
    );
    return rows.map((row) => ({
      code: row.code,
      label: row.label,
      poolCategory: row.pool_category as PrayerCategory,
      sortOrder: row.sort_order,
      promiseCount: row.n,
    }));
  }

  /**
   * FR-503 — the promises under a circumstance's own headings (not their sub-headings, which may
   * belong to another circumstance), headings in the owner-reviewed order (packs before 0.7.1: the
   * source's order); a passage listed twice shows once, and one the owner left out of this list
   * (0.11.0+) does not show.
   */
  async getCircumstancePromises(code: string): Promise<CircumstancePromise[]> {
    const pack = await this.requirePack();
    const tables = await this.packTables(pack);
    const ordered = tables.has('signal_circumstance_headings');
    const { rows } = await this.contentDb.query<SignalRow>(
      `SELECT ${SIGNAL_COLUMNS}
         FROM ${pack}.verse_signals v
         JOIN ${pack}.signal_headings h ON h.heading_id = v.heading_id
         ${ordered ? `LEFT JOIN ${pack}.signal_circumstance_headings o ON o.heading_id = h.heading_id` : ''}
        WHERE h.circumstance = ? AND v.category = 'PROMISE' ${notOmitted(pack, tables)}
        ORDER BY ${ordered ? 'o.sort_order IS NULL, o.sort_order ASC, ' : ''}v.signal_id ASC`,
      [code],
    );
    const seen = new Set<string>();
    const promises: CircumstancePromise[] = [];
    for (const row of rows) {
      const key = `${row.start_verse_id}-${row.end_verse_id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      promises.push({ ...mapSignalRow(row), headingTitle: row.heading_title ?? '' });
    }
    return promises;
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

  /** FR-502 — how many different passages of each category a book holds (the lengths of its lists). */
  async getBookSignalCounts(book: number): Promise<Record<SignalCategory, number>> {
    const pack = await this.requirePack();
    const start = book * 1_000_000;
    const { rows } = await this.contentDb.query<{ category: SignalCategory; n: number }>(
      `SELECT category, COUNT(DISTINCT start_verse_id || '-' || end_verse_id) AS n
         FROM ${pack}.verse_signals
        WHERE start_verse_id <= ? AND end_verse_id >= ?
        GROUP BY category`,
      [start + 999_999, start],
    );
    const counts: Record<SignalCategory, number> = { PROMISE: 0, COMMAND: 0, WARNING: 0, WISDOM: 0 };
    for (const row of rows) counts[row.category] = row.n;
    return counts;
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

  /** FR-505 — every passage a source lists as a promise (the daily ones included). */
  async getPromiseRanges(): Promise<PromiseRange[]> {
    const pack = await this.requirePack();
    const { rows } = await this.contentDb.query<{ start_verse_id: number; end_verse_id: number }>(
      `SELECT start_verse_id, end_verse_id FROM ${pack}.verse_signals WHERE category = 'PROMISE'
       UNION
       SELECT start_verse_id, end_verse_id FROM ${pack}.daily_promises`,
    );
    return rows.map((row) => ({ startVerseId: row.start_verse_id, endVerseId: row.end_verse_id }));
  }

  /**
   * Tables in the attached pack: packs before 0.5.0 carry `signal_conditions`, not parts. Read on
   * every card load (not cached), so a pack upgraded from Library mid-session is read correctly.
   */
  private async packTables(pack: string): Promise<Set<string>> {
    const { rows } = await this.contentDb.query<{ name: string }>(`SELECT name FROM ${pack}.sqlite_master WHERE type = 'table'`);
    return new Set(rows.map((row) => row.name));
  }

  private async getParts(pack: string, tables: Set<string>, signalId: number, translationCode?: string): Promise<SignalPart[]> {
    const byTranslation = translationCode === undefined ? '' : 'AND translation_code = ?';
    const params = translationCode === undefined ? [signalId] : [signalId, translationCode];
    if (tables.has('signal_parts')) {
      const { rows } = await this.contentDb.query<{
        translation_code: string;
        verse_id: number;
        seq: number;
        end_char: number | null;
        party: string;
        role: string;
        rule: string;
      }>(
        `SELECT translation_code, verse_id, seq, end_char, party, role, rule
           FROM ${pack}.signal_parts
          WHERE signal_id = ? ${byTranslation}
          ORDER BY translation_code ASC, seq ASC`,
        params,
      );
      const parts: SignalPart[] = [];
      let previous: { code: string; end: number } | null = null;
      for (const row of rows) {
        const startChar: number = previous !== null && previous.code === row.translation_code ? previous.end : 0;
        parts.push({
          translationCode: row.translation_code,
          verseId: row.verse_id,
          seq: row.seq,
          startChar,
          endChar: row.end_char,
          party: row.party as SignalParty,
          role: row.role as SignalPartRole,
          rule: row.rule,
        });
        previous = { code: row.translation_code, end: row.end_char ?? startChar };
      }
      return parts;
    }
    if (!tables.has('signal_conditions')) return [];
    // Packs before 0.5.0: a condition and its promise, read as the reader's part and God's.
    const { rows } = await this.contentDb.query<{ translation_code: string; condition_verse_id: number; condition_end_char: number; rule: string }>(
      `SELECT translation_code, condition_verse_id, condition_end_char, rule
         FROM ${pack}.signal_conditions
        WHERE signal_id = ? ${byTranslation}
        ORDER BY translation_code ASC`,
      params,
    );
    return rows.flatMap((row) => [
      { translationCode: row.translation_code, verseId: row.condition_verse_id, seq: 1, startChar: 0, endChar: row.condition_end_char, party: 'HUMAN', role: 'DO', rule: row.rule },
      { translationCode: row.translation_code, verseId: row.condition_verse_id, seq: 2, startChar: row.condition_end_char, endChar: null, party: 'GOD', role: 'WILL_DO', rule: row.rule },
    ]);
  }

  /** The most specific curated passage that holds the verse (who spoke, to whom). */
  private async getContext(pack: string, verseId: number): Promise<SignalContext | null> {
    const { rows } = await this.contentDb.query<{ context_line: string; human_label: string; reach: string }>(
      `SELECT context_line, human_label, reach
         FROM ${pack}.passage_contexts
        WHERE start_verse_id <= ? AND end_verse_id >= ?
        ORDER BY (end_verse_id - start_verse_id) ASC
        LIMIT 1`,
      [verseId, verseId],
    );
    const row = rows[0];
    return row === undefined ? null : { contextLine: row.context_line, humanLabel: row.human_label, reach: row.reach as SignalReach };
  }

  private async getReading(pack: string, startVerseId: number, endVerseId: number): Promise<SignalReading | null> {
    const { rows } = await this.contentDb.query<{ reading: string; reach: string }>(
      `SELECT reading, reach FROM ${pack}.signal_readings WHERE start_verse_id = ? AND end_verse_id = ?`,
      [startVerseId, endVerseId],
    );
    const row = rows[0];
    return row === undefined ? null : { reading: row.reading, reach: row.reach as SignalReach };
  }

  /** The written opening prayer for a passage that may have no card (a daily promise). */
  async getPassageOpening(startVerseId: number, endVerseId: number): Promise<SignalOpening | null> {
    const pack = await this.requirePack();
    const tables = await this.packTables(pack);
    return tables.has('signal_openings') ? await this.getOpening(pack, startVerseId, endVerseId) : null;
  }

  private async getOpening(pack: string, startVerseId: number, endVerseId: number): Promise<SignalOpening | null> {
    // `*`, because pack 0.8.0 has the table without its `closing` column.
    const { rows } = await this.contentDb.query<{ opening: string; closing?: string | null }>(
      `SELECT * FROM ${pack}.signal_openings WHERE start_verse_id = ? AND end_verse_id = ?`,
      [startVerseId, endVerseId],
    );
    const row = rows[0];
    return row === undefined ? null : { opening: row.opening, closing: row.closing ?? null };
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

/** SQL that drops the passages left out of a heading's circumstance list; packs before 0.11.0 have none. */
function notOmitted(pack: string, tables: ReadonlySet<string>): string {
  if (!tables.has('signal_circumstance_omissions')) return '';
  return `AND NOT EXISTS (SELECT 1 FROM ${pack}.signal_circumstance_omissions x
            WHERE x.code = h.circumstance AND x.start_verse_id = v.start_verse_id AND x.end_verse_id = v.end_verse_id)`;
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
