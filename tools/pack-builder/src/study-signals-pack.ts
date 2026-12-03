// tools/pack-builder — STUDY_SIGNALS pack ETL (`study_signals`; B4 §4.2 pack type 5, A2 FR-501–FR-507).
//
// Scripture Signals come ONLY from established, attributed compilations (SIG-SRC): the pack holds
// each source's own headings and the verse REFERENCES it lists, never translation text, so the
// reader shows them in whatever translation the user has open. Every signal row names its source,
// and each source carries the attribution text the signal card displays.

import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

import { DatabaseSync } from './node-sqlite';
import {
  assertPackMetadata,
  closeAndDiscard,
  closeQuietly,
  insertPackMetadata,
  isStrictCanonicalVerseId,
  packIntegrityFailed,
  packSourceInvalid,
  packageArtifacts,
  verifyPackDatabase,
  type PackBuildArtifacts,
  type PackBuildOptions,
  type PackMetadataInput,
} from './pack-common';

import { STUDY_SIGNALS_PACK_DDL, type SignalCategory } from '@breath-and-word/core';

import { GOD_ROLES, HUMAN_ROLES, REACHES, type SignalParty, type SignalPartRole, type SignalReach } from './datasets/signal-parts';

/** The runtime's default signals pack id. */
export const STUDY_SIGNALS_PACK_ID = 'study_signals';

const CATEGORIES: readonly SignalCategory[] = ['PROMISE', 'COMMAND', 'WARNING', 'WISDOM'];
const SAFE_ID = /^[a-z0-9][a-z0-9_.:-]*$/;
const CIRCUMSTANCE = /^[A-Z][A-Z_]*$/;

export interface SignalSourceInput {
  sourceId: string;
  title: string;
  compiler: string;
  /** The exact edition the references were taken from. */
  edition: string;
  license: string;
  /** Shown on every signal card from this source (FR-501). */
  attributionText: string;
  sourceUrl?: string;
}

export interface SignalHeadingInput {
  headingId: string;
  sourceId: string;
  parentId?: string | null;
  /** Verbatim from the source. */
  title: string;
  sortOrder: number;
  /** Optional FR-503 circumstance chip, e.g. `AFRAID` (owner-reviewed mapping). */
  circumstance?: string | null;
  /** The heading's place within its circumstance (the owner-reviewed order); absent = the source's order. */
  circumstanceOrder?: number;
}

export interface VerseSignalInput {
  category: SignalCategory;
  startVerseId: number;
  endVerseId: number;
  sourceId: string;
  headingId?: string | null;
  /** Groups the ranges of one source entry ("1 Cor 15:55, 57" is one entry, two ranges). */
  entrySeq: number;
  /** Where in the source this entry is, for audit (e.g. the citation as printed). */
  sourceLocator: string;
  /** The verse's parts (who is asked, what God does), one set per translation (D1 §4.7). */
  parts?: SignalPartsInput[];
}

export interface SignalPartsInput {
  translationCode: string;
  verseId: number;
  /** The split rule that found the parts (or OVERRIDE). */
  rule: string;
  /** In order; each part ends at `endChar` (the last at the end of the verse, `null`). */
  parts: { endChar: number | null; party: SignalParty; role: SignalPartRole }[];
}

export interface PassageContextRow {
  startVerseId: number;
  endVerseId: number;
  contextLine: string;
  humanLabel: string;
  reach: SignalReach;
}

/** An owner-approved "For me" reading (only approved lines reach the pack). */
export interface SignalReadingInput {
  startVerseId: number;
  endVerseId: number;
  reach: SignalReach;
  reading: string;
}

/** An owner-approved first line for "A prayer to begin" (only approved lines reach the pack). */
export interface SignalOpeningInput {
  startVerseId: number;
  endVerseId: number;
  opening: string;
  /** Replaces the shared ending of the prayer. */
  closing?: string;
}

/** FR-503 — one "Promises for when I'm…" choice and the FR-202 pool category a kept promise goes into. */
export interface SignalCircumstanceInput {
  /** e.g. `AFRAID`; headings name it in their `circumstance`. */
  code: string;
  /** Completes "Promises for when I'm…", e.g. "afraid". */
  label: string;
  poolCategory: string;
  sortOrder: number;
}

const POOL_CATEGORIES = ['ANXIETY', 'GUIDANCE', 'THANKSGIVING', 'FAMILY', 'FINANCE', 'HEALING', 'CUSTOM'];

export interface SignalCollectionInput {
  collectionId: string;
  title: string;
  sourceId: string;
  sortOrder: number;
  items: { startVerseId: number; endVerseId: number; label?: string }[];
}

export interface DailyPromiseInput {
  sourceId: string;
  month: number;
  day: number;
  title: string;
  startVerseId: number;
  endVerseId: number;
  /** Verbatim public-domain text. */
  reflection: string;
}

/** Normalized, dependency-free input to the study-signals pack builder. */
export interface StudySignalsPackSource {
  metadata: PackMetadataInput;
  sources: SignalSourceInput[];
  headings: SignalHeadingInput[];
  signals: VerseSignalInput[];
  circumstances?: SignalCircumstanceInput[];
  /** Passages the owner left out of one circumstance's list. */
  circumstanceOmissions?: { code: string; startVerseId: number; endVerseId: number }[];
  collections?: SignalCollectionInput[];
  dailyPromises?: DailyPromiseInput[];
  passageContexts?: PassageContextRow[];
  readings?: SignalReadingInput[];
  openings?: SignalOpeningInput[];
}

export interface StudySignalsPackBuildStats {
  sourceCount: number;
  headingCount: number;
  signalCount: number;
  collectionCount: number;
  dailyPromiseCount: number;
  /** Split verses across all translations (each has two or more parts). */
  splitCount: number;
  contextCount: number;
  readingCount: number;
  openingCount: number;
  circumstanceCount: number;
}

function text(value: unknown, where: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw packSourceInvalid(`${where} must be a non-empty string.`);
  }
  return value.trim();
}

function optionalText(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

function safeId(value: unknown, where: string): string {
  const id = text(value, where);
  if (!SAFE_ID.test(id)) throw packSourceInvalid(`${where} "${id}" must match ${SAFE_ID.source}.`);
  return id;
}

function positiveInt(value: unknown, where: string): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1) {
    throw packSourceInvalid(`${where} must be an integer >= 1.`);
  }
  return value;
}

function range(start: unknown, end: unknown, where: string): { start: number; end: number } {
  if (!isStrictCanonicalVerseId(start)) throw packSourceInvalid(`${where}.startVerseId ${String(start)} is not a BBCCCVVV id.`);
  if (!isStrictCanonicalVerseId(end)) throw packSourceInvalid(`${where}.endVerseId ${String(end)} is not a BBCCCVVV id.`);
  if (end < start) throw packSourceInvalid(`${where}: endVerseId precedes startVerseId.`);
  return { start, end };
}

function array<T>(value: unknown, where: string): T[] {
  if (!Array.isArray(value)) throw packSourceInvalid(`${where} must be an array.`);
  return value as T[];
}

/** Build `study_signals.sqlite` from a normalized source (B4 §4.2 pack type 5). */
export function buildStudySignalsPackDatabase(
  source: StudySignalsPackSource,
  sqlitePath: string,
): StudySignalsPackBuildStats {
  assertPackMetadata(source.metadata, 'STUDY_SIGNALS');

  const sourceIds = new Set<string>();
  const sources = array<SignalSourceInput>(source.sources, 'sources').map((s, index) => {
    const at = `sources[${index}]`;
    const id = safeId(s.sourceId, `${at}.sourceId`);
    if (sourceIds.has(id)) throw packSourceInvalid(`${at}.sourceId "${id}" is duplicated.`);
    sourceIds.add(id);
    return {
      id,
      title: text(s.title, `${at}.title`),
      compiler: text(s.compiler, `${at}.compiler`),
      edition: text(s.edition, `${at}.edition`),
      license: text(s.license, `${at}.license`),
      attribution: text(s.attributionText, `${at}.attributionText`),
      url: optionalText(s.sourceUrl),
    };
  });
  if (sources.length === 0) throw packSourceInvalid('sources must not be empty: every signal needs an attributed source.');
  const knownSource = (id: unknown, where: string): string => {
    const value = text(id, where);
    if (!sourceIds.has(value)) throw packSourceInvalid(`${where} "${value}" is not a declared source.`);
    return value;
  };

  const circumstanceCodes = new Set<string>();
  const circumstances = array<SignalCircumstanceInput>(source.circumstances ?? [], 'circumstances').map((c, index) => {
    const at = `circumstances[${index}]`;
    const code = text(c.code, `${at}.code`);
    if (!CIRCUMSTANCE.test(code)) throw packSourceInvalid(`${at}.code "${code}" must match ${CIRCUMSTANCE.source}.`);
    if (circumstanceCodes.has(code)) throw packSourceInvalid(`${at}.code "${code}" is duplicated.`);
    circumstanceCodes.add(code);
    const poolCategory = text(c.poolCategory, `${at}.poolCategory`);
    if (!POOL_CATEGORIES.includes(poolCategory)) {
      throw packSourceInvalid(`${at}.poolCategory "${poolCategory}" must be one of ${POOL_CATEGORIES.join(', ')}.`);
    }
    return { code, label: text(c.label, `${at}.label`), poolCategory, sortOrder: positiveInt(c.sortOrder, `${at}.sortOrder`) };
  });

  const omissions = array<{ code: string; startVerseId: number; endVerseId: number }>(source.circumstanceOmissions ?? [], 'circumstanceOmissions').map((o, index) => {
    const at = `circumstanceOmissions[${index}]`;
    if (!circumstanceCodes.has(o.code)) throw packSourceInvalid(`${at}.code "${o.code}" is not a declared circumstance.`);
    return { code: o.code, ...range(o.startVerseId, o.endVerseId, at) };
  });

  const headingSource = new Map<string, string>();
  const headings = array<SignalHeadingInput>(source.headings, 'headings').map((h, index) => {
    const at = `headings[${index}]`;
    const id = safeId(h.headingId, `${at}.headingId`);
    if (headingSource.has(id)) throw packSourceInvalid(`${at}.headingId "${id}" is duplicated.`);
    const sourceId = knownSource(h.sourceId, `${at}.sourceId`);
    headingSource.set(id, sourceId);
    const circumstance = optionalText(h.circumstance);
    if (circumstance !== null && !CIRCUMSTANCE.test(circumstance)) {
      throw packSourceInvalid(`${at}.circumstance "${circumstance}" must match ${CIRCUMSTANCE.source}.`);
    }
    if (circumstance !== null && circumstances.length > 0 && !circumstanceCodes.has(circumstance)) {
      throw packSourceInvalid(`${at}.circumstance "${circumstance}" is not a declared circumstance.`);
    }
    return {
      id,
      sourceId,
      parentId: optionalText(h.parentId),
      title: text(h.title, `${at}.title`),
      sortOrder: positiveInt(h.sortOrder, `${at}.sortOrder`),
      circumstance,
      circumstanceOrder: circumstance === null ? null : (h.circumstanceOrder ?? null),
    };
  });
  headings.forEach((h, index) => {
    if (h.parentId === null) return;
    const parentSource = headingSource.get(h.parentId);
    if (parentSource === undefined) throw packSourceInvalid(`headings[${index}].parentId "${h.parentId}" is not a heading.`);
    if (parentSource !== h.sourceId) throw packSourceInvalid(`headings[${index}]: parent belongs to another source.`);
  });

  const signals = array<VerseSignalInput>(source.signals, 'signals').map((s, index) => {
    const at = `signals[${index}]`;
    if (!CATEGORIES.includes(s.category)) {
      throw packSourceInvalid(`${at}.category "${String(s.category)}" is not one of ${CATEGORIES.join(', ')}.`);
    }
    const sourceId = knownSource(s.sourceId, `${at}.sourceId`);
    const headingId = optionalText(s.headingId);
    if (headingId !== null && headingSource.get(headingId) !== sourceId) {
      throw packSourceInvalid(`${at}.headingId "${headingId}" is not a heading of source "${sourceId}".`);
    }
    const { start, end } = range(s.startVerseId, s.endVerseId, at);
    return {
      category: s.category,
      start,
      end,
      sourceId,
      headingId,
      entrySeq: positiveInt(s.entrySeq, `${at}.entrySeq`),
      locator: text(s.sourceLocator, `${at}.sourceLocator`),
      parts: array<SignalPartsInput>(s.parts ?? [], `${at}.parts`).map((p, i) => {
        const where = `${at}.parts[${i}]`;
        if (!isStrictCanonicalVerseId(p.verseId) || p.verseId < start || p.verseId > end) {
          throw packSourceInvalid(`${where}.verseId must be a verse of this signal.`);
        }
        const list = array<SignalPartsInput['parts'][number]>(p.parts, `${where}.parts`);
        if (list.length < 2) throw packSourceInvalid(`${where}.parts must hold at least two parts.`);
        let previous = 0;
        const parts = list.map((part, j) => {
          const w = `${where}.parts[${j}]`;
          const last = j === list.length - 1;
          if (last ? part.endChar !== null : part.endChar === null) {
            throw packSourceInvalid(`${w}.endChar must be null for the last part only.`);
          }
          if (!last) {
            const endChar = positiveInt(part.endChar, `${w}.endChar`);
            if (endChar <= previous) throw packSourceInvalid(`${w}.endChar must increase.`);
            previous = endChar;
          }
          const roles = part.party === 'GOD' ? GOD_ROLES : part.party === 'HUMAN' ? HUMAN_ROLES : [];
          if (!roles.includes(part.role)) {
            throw packSourceInvalid(`${w}: role "${String(part.role)}" does not belong to party "${String(part.party)}".`);
          }
          return { endChar: part.endChar, party: part.party, role: part.role };
        });
        return { code: text(p.translationCode, `${where}.translationCode`), verseId: p.verseId, rule: text(p.rule, `${where}.rule`), parts };
      }),
    };
  });

  const collectionIds = new Set<string>();
  const collections = array<SignalCollectionInput>(source.collections ?? [], 'collections').map((c, index) => {
    const at = `collections[${index}]`;
    const id = safeId(c.collectionId, `${at}.collectionId`);
    if (collectionIds.has(id)) throw packSourceInvalid(`${at}.collectionId "${id}" is duplicated.`);
    collectionIds.add(id);
    const items = array<SignalCollectionInput['items'][number]>(c.items, `${at}.items`).map((item, i) => ({
      ...range(item.startVerseId, item.endVerseId, `${at}.items[${i}]`),
      label: optionalText(item.label),
    }));
    if (items.length === 0) throw packSourceInvalid(`${at}.items must not be empty.`);
    return {
      id,
      title: text(c.title, `${at}.title`),
      sourceId: knownSource(c.sourceId, `${at}.sourceId`),
      sortOrder: positiveInt(c.sortOrder, `${at}.sortOrder`),
      items,
    };
  });

  const dayKeys = new Set<string>();
  const daily = array<DailyPromiseInput>(source.dailyPromises ?? [], 'dailyPromises').map((d, index) => {
    const at = `dailyPromises[${index}]`;
    const sourceId = knownSource(d.sourceId, `${at}.sourceId`);
    const month = positiveInt(d.month, `${at}.month`);
    const day = positiveInt(d.day, `${at}.day`);
    if (month > 12 || day > 31) throw packSourceInvalid(`${at}: ${month}/${day} is not a calendar day.`);
    const key = `${sourceId}:${month}:${day}`;
    if (dayKeys.has(key)) throw packSourceInvalid(`${at}: day ${month}/${day} is duplicated for "${sourceId}".`);
    dayKeys.add(key);
    return {
      sourceId,
      month,
      day,
      title: text(d.title, `${at}.title`),
      ...range(d.startVerseId, d.endVerseId, at),
      reflection: text(d.reflection, `${at}.reflection`),
    };
  });

  const reach = (value: unknown, where: string): SignalReach => {
    if (!REACHES.includes(value as SignalReach)) throw packSourceInvalid(`${where} "${String(value)}" must be one of ${REACHES.join(', ')}.`);
    return value as SignalReach;
  };
  const contextKeys = new Set<string>();
  const contexts = array<PassageContextRow>(source.passageContexts ?? [], 'passageContexts').map((c, index) => {
    const at = `passageContexts[${index}]`;
    const r = range(c.startVerseId, c.endVerseId, at);
    const key = `${r.start}-${r.end}`;
    if (contextKeys.has(key)) throw packSourceInvalid(`${at}: range ${key} is duplicated.`);
    contextKeys.add(key);
    return { ...r, line: text(c.contextLine, `${at}.contextLine`), label: text(c.humanLabel, `${at}.humanLabel`), reach: reach(c.reach, `${at}.reach`) };
  });
  const readingKeys = new Set<string>();
  const readings = array<SignalReadingInput>(source.readings ?? [], 'readings').map((r, index) => {
    const at = `readings[${index}]`;
    const v = range(r.startVerseId, r.endVerseId, at);
    const key = `${v.start}-${v.end}`;
    if (readingKeys.has(key)) throw packSourceInvalid(`${at}: range ${key} is duplicated.`);
    readingKeys.add(key);
    return { ...v, reach: reach(r.reach, `${at}.reach`), reading: text(r.reading, `${at}.reading`) };
  });
  // An opening whose range matches no mark or daily promise would never be shown, so a mistyped range stops the build.
  const shownRanges = new Set([...signals, ...daily].map((s) => `${s.start}-${s.end}`));
  const openingKeys = new Set<string>();
  const openings = array<SignalOpeningInput>(source.openings ?? [], 'openings').map((o, index) => {
    const at = `openings[${index}]`;
    const v = range(o.startVerseId, o.endVerseId, at);
    const key = `${v.start}-${v.end}`;
    if (openingKeys.has(key)) throw packSourceInvalid(`${at}: range ${key} is duplicated.`);
    if (!shownRanges.has(key)) throw packSourceInvalid(`${at}: no signal or daily promise has the range ${key}.`);
    openingKeys.add(key);
    return { ...v, opening: text(o.opening, `${at}.opening`), closing: o.closing === undefined ? null : text(o.closing, `${at}.closing`) };
  });

  rmSync(sqlitePath, { force: true });
  const db = new DatabaseSync(sqlitePath);
  try {
    db.exec(STUDY_SIGNALS_PACK_DDL);
    db.exec('BEGIN');
    insertPackMetadata(db, source.metadata);

    const insertSource = db.prepare(
      `INSERT INTO signal_sources (source_id, title, compiler, edition, license, attribution_text, source_url)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const s of sources) insertSource.run(s.id, s.title, s.compiler, s.edition, s.license, s.attribution, s.url);

    // Parents first, so the self-referencing foreign key holds row by row.
    const insertHeading = db.prepare(
      `INSERT INTO signal_headings (heading_id, source_id, parent_id, title, sort_order, circumstance)
       VALUES (?, ?, ?, ?, ?, ?)`,
    );
    const inserted = new Set<string>();
    let pending = headings;
    while (pending.length > 0) {
      const next = pending.filter((h) => h.parentId !== null && !inserted.has(h.parentId));
      const ready = pending.filter((h) => h.parentId === null || inserted.has(h.parentId));
      if (ready.length === 0) throw packSourceInvalid('headings contain a parent cycle.');
      for (const h of ready) {
        insertHeading.run(h.id, h.sourceId, h.parentId, h.title, h.sortOrder, h.circumstance);
        inserted.add(h.id);
      }
      pending = next;
    }

    const insertSignal = db.prepare(
      `INSERT INTO verse_signals (category, start_verse_id, end_verse_id, source_id, heading_id, entry_seq, source_locator)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    );
    const insertPart = db.prepare(
      `INSERT INTO signal_parts (signal_id, translation_code, verse_id, seq, end_char, party, role, rule)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    let splitCount = 0;
    for (const s of signals) {
      const { lastInsertRowid } = insertSignal.run(s.category, s.start, s.end, s.sourceId, s.headingId, s.entrySeq, s.locator);
      for (const p of s.parts) {
        p.parts.forEach((part, seq) => insertPart.run(lastInsertRowid, p.code, p.verseId, seq + 1, part.endChar, part.party, part.role, p.rule));
        splitCount += 1;
      }
    }

    const insertContext = db.prepare(
      `INSERT INTO passage_contexts (start_verse_id, end_verse_id, context_line, human_label, reach) VALUES (?, ?, ?, ?, ?)`,
    );
    for (const c of contexts) insertContext.run(c.start, c.end, c.line, c.label, c.reach);
    const insertReading = db.prepare(`INSERT INTO signal_readings (start_verse_id, end_verse_id, reach, reading) VALUES (?, ?, ?, ?)`);
    for (const r of readings) insertReading.run(r.start, r.end, r.reach, r.reading);
    const insertOpening = db.prepare(`INSERT INTO signal_openings (start_verse_id, end_verse_id, opening, closing) VALUES (?, ?, ?, ?)`);
    for (const o of openings) insertOpening.run(o.start, o.end, o.opening, o.closing);
    const insertCircumstanceHeading = db.prepare('INSERT INTO signal_circumstance_headings (heading_id, sort_order) VALUES (?, ?)');
    for (const h of headings) if (h.circumstanceOrder !== null) insertCircumstanceHeading.run(h.id, h.circumstanceOrder);
    const insertCircumstance = db.prepare(
      'INSERT INTO signal_circumstances (code, label, pool_category, sort_order) VALUES (?, ?, ?, ?)',
    );
    for (const c of circumstances) insertCircumstance.run(c.code, c.label, c.poolCategory, c.sortOrder);
    const insertOmission = db.prepare('INSERT INTO signal_circumstance_omissions (code, start_verse_id, end_verse_id) VALUES (?, ?, ?)');
    for (const o of omissions) insertOmission.run(o.code, o.start, o.end);

    const insertCollection = db.prepare(
      'INSERT INTO signal_collections (collection_id, title, source_id, sort_order) VALUES (?, ?, ?, ?)',
    );
    const insertItem = db.prepare(
      `INSERT INTO signal_collection_items (collection_id, seq, start_verse_id, end_verse_id, label)
       VALUES (?, ?, ?, ?, ?)`,
    );
    for (const c of collections) {
      insertCollection.run(c.id, c.title, c.sourceId, c.sortOrder);
      c.items.forEach((item, i) => insertItem.run(c.id, i + 1, item.start, item.end, item.label));
    }

    const insertDaily = db.prepare(
      `INSERT INTO daily_promises (source_id, month, day, title, start_verse_id, end_verse_id, reflection)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const d of daily) insertDaily.run(d.sourceId, d.month, d.day, d.title, d.start, d.end, d.reflection);

    db.exec('COMMIT');

    verifyPackDatabase(db, source.metadata);
    const unattributed = (
      db
        .prepare(
          `SELECT COUNT(*) AS n FROM verse_signals v
            WHERE NOT EXISTS (SELECT 1 FROM signal_sources s WHERE s.source_id = v.source_id AND length(trim(s.attribution_text)) > 0)`,
        )
        .get() as { n: number }
    ).n;
    if (unattributed > 0) throw packIntegrityFailed(source.metadata.packId, `${unattributed} signal(s) have no attributed source.`);

    return {
      sourceCount: sources.length,
      headingCount: headings.length,
      signalCount: signals.length,
      collectionCount: collections.length,
      dailyPromiseCount: daily.length,
      splitCount,
      contextCount: contexts.length,
      readingCount: readings.length,
      openingCount: openings.length,
      circumstanceCount: circumstances.length,
    };
  } catch (error) {
    closeAndDiscard(db, sqlitePath);
    throw error;
  } finally {
    closeQuietly(db);
  }
}

/** Build the study-signals `.sqlite`, gzip it, and describe it as a manifest entry. */
export function buildStudySignalsPackArtifacts(
  source: StudySignalsPackSource,
  outDir: string,
  options: PackBuildOptions,
): PackBuildArtifacts & { stats: StudySignalsPackBuildStats } {
  mkdirSync(outDir, { recursive: true });
  const sqlitePath = join(outDir, `${source.metadata.packId}-${source.metadata.contentVersion.trim()}.sqlite`);
  const stats = buildStudySignalsPackDatabase(source, sqlitePath);
  return { ...packageArtifacts(sqlitePath, source.metadata, options), stats };
}

/** Narrow a loaded JSON source to a study-signals source by its declared pack type. */
export function isStudySignalsPackSource(value: { metadata?: { packType?: unknown } }): value is StudySignalsPackSource {
  return value.metadata?.packType === 'STUDY_SIGNALS';
}
