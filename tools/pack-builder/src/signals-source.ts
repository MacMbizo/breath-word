// Scripture Signals sources (SIG-SRC) → a normalized `StudySignalsPackSource` (A2 FR-501–FR-503).
// Attribution text is fixed here, per B5 §4.4: every signal names its compilation and edition.

import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

import { CLARKE_SOURCE_ID, parseClarkePromises, type ClarkeParseResult } from './datasets/clarke';
import { parseCircumstanceTable, withCircumstances } from './datasets/circumstances';
import { COMMANDMENTS_613_SOURCE_ID, parseCommandments613, type Commandment } from './datasets/commandments';
import { splitCondition } from './datasets/conditions';
import { NAVE_SOURCE_ID, parseNaveSignals, type NaveParseResult } from './datasets/nave';
import { chapterExtents } from './datasets/reading-plans';
import {
  classifyParts,
  contextFor,
  draftReading,
  mergeReadings,
  parseOpeningsCsv,
  parseReadingsCsv,
  type ClassifiedPart,
  type PartOverride,
  type PassageContextInput,
  type ReadingRow,
} from './datasets/signal-parts';
import { SPURGEON_SOURCE_ID, parseFaithsCheckbook, type SpurgeonParseResult } from './datasets/spurgeon';
import { DatabaseSync } from './node-sqlite';
import { packSourceInvalid } from './pack-common';
import { STUDY_SIGNALS_PACK_ID, type SignalPartsInput, type StudySignalsPackSource } from './study-signals-pack';

import { formatCanonicalRange } from '@breath-and-word/core';

export const SCRIPTURE_SOURCE_ID = 'scripture';

/** BibleData is CC BY 4.0: the credit must name the author and link the licence (B5). */
export const BIBLEDATA_ATTRIBUTION =
  "Commands, warnings and wisdom from Orville J. Nave's Topical Bible (public domain), and the 613 commandments " +
  "(Maimonides' enumeration), both as structured by BibleData, © Brady Stephenson, licensed CC BY 4.0 — " +
  'https://creativecommons.org/licenses/by/4.0/ (https://github.com/BradyStephenson/bible-data).';

export const STUDY_SIGNALS_ATTRIBUTION =
  'Promises compiled by Samuel Clarke (1684–1750), A Collection of the Promises of Scripture, under their ' +
  'Proper Heads (Boston: Munroe & Francis, 1803; public domain). Headings as reformatted by Tom Stewart ' +
  '(Precious Bible Promises, 2009, whatsaiththescripture.com). Daily promises and reflections from C. H. Spurgeon, ' +
  "Faith's Checkbook (1888; public domain), text digitized by the Christian Classics Ethereal Library (ccel.org). " +
  'Named collections are passages defined by Scripture.';

/** The New Testament's "one another" commands to believers, found by searching the KJV text; [start, end?]. */
const ONE_ANOTHER: readonly (readonly [book: number, chapter: number, verse: number, endVerse?: number])[] = [
  [43, 13, 14], [43, 13, 34, 35], [43, 15, 12], [43, 15, 17],
  [45, 12, 10], [45, 12, 16], [45, 13, 8], [45, 14, 13], [45, 15, 7], [45, 16, 16],
  [46, 11, 33], [46, 12, 25], [46, 16, 20], [47, 13, 12],
  [48, 5, 13], [48, 5, 26], [48, 6, 2], [49, 4, 2], [49, 4, 32], [49, 5, 21],
  [51, 3, 9], [51, 3, 13], [51, 3, 16], [52, 4, 18], [52, 5, 11], [58, 3, 13], [58, 10, 24, 25],
  [59, 4, 11], [59, 5, 16], [60, 1, 22], [60, 3, 8], [60, 4, 9], [60, 4, 10], [60, 5, 5], [60, 5, 14],
  [62, 3, 11], [62, 3, 23], [62, 4, 7], [62, 4, 11], [63, 1, 5],
];

const v = (book: number, chapter: number, verse: number): number => book * 1_000_000 + chapter * 1_000 + verse;

/** Passages the text itself defines (FR-502), credited to Scripture; the list is owner-reviewed. */
export function scriptureCollections(): NonNullable<StudySignalsPackSource['collections']> {
  return [
    {
      collectionId: 'beatitudes',
      title: 'The Beatitudes',
      sourceId: SCRIPTURE_SOURCE_ID,
      sortOrder: 1,
      items: Array.from({ length: 10 }, (_, i) => ({ startVerseId: v(40, 5, 3 + i), endVerseId: v(40, 5, 3 + i) })),
    },
    {
      collectionId: 'ten_commandments',
      title: 'The Ten Commandments',
      sourceId: SCRIPTURE_SOURCE_ID,
      sortOrder: 2,
      items: [
        { startVerseId: v(2, 20, 1), endVerseId: v(2, 20, 17), label: 'Exodus 20' },
        { startVerseId: v(5, 5, 6), endVerseId: v(5, 5, 21), label: 'Deuteronomy 5' },
      ],
    },
    {
      collectionId: 'lords_prayer',
      title: "The Lord's Prayer",
      sourceId: SCRIPTURE_SOURCE_ID,
      sortOrder: 3,
      items: [
        { startVerseId: v(40, 6, 9), endVerseId: v(40, 6, 13), label: 'Matthew 6' },
        { startVerseId: v(42, 11, 2), endVerseId: v(42, 11, 4), label: 'Luke 11' },
      ],
    },
    {
      collectionId: 'fruit_of_the_spirit',
      title: 'The Fruit of the Spirit',
      sourceId: SCRIPTURE_SOURCE_ID,
      sortOrder: 4,
      items: [{ startVerseId: v(48, 5, 22), endVerseId: v(48, 5, 23), label: 'Galatians 5' }],
    },
    {
      collectionId: 'i_am_sayings',
      title: 'The “I AM” Sayings of Jesus',
      sourceId: SCRIPTURE_SOURCE_ID,
      sortOrder: 5,
      items: [
        { startVerseId: v(43, 6, 35), endVerseId: v(43, 6, 35), label: 'The bread of life' },
        { startVerseId: v(43, 8, 12), endVerseId: v(43, 8, 12), label: 'The light of the world' },
        { startVerseId: v(43, 10, 7), endVerseId: v(43, 10, 9), label: 'The door' },
        { startVerseId: v(43, 10, 11), endVerseId: v(43, 10, 11), label: 'The good shepherd' },
        { startVerseId: v(43, 11, 25), endVerseId: v(43, 11, 26), label: 'The resurrection, and the life' },
        { startVerseId: v(43, 14, 6), endVerseId: v(43, 14, 6), label: 'The way, the truth, and the life' },
        { startVerseId: v(43, 15, 1), endVerseId: v(43, 15, 5), label: 'The true vine' },
      ],
    },
    {
      collectionId: 'one_another',
      title: 'The “One Another” Commands',
      sourceId: SCRIPTURE_SOURCE_ID,
      sortOrder: 6,
      items: ONE_ANOTHER.map(([book, chapter, verse, endVerse]) => ({
        startVerseId: v(book, chapter, verse),
        endVerseId: v(book, chapter, endVerse ?? verse),
      })),
    },
  ];
}

/** Assemble the pack source from a parsed Clarke edition. */
export function studySignalsSourceFromClarke(
  clarke: ClarkeParseResult,
  contentVersion: string,
  builtAt: string,
): StudySignalsPackSource {
  return {
    metadata: {
      packId: STUDY_SIGNALS_PACK_ID,
      packType: 'STUDY_SIGNALS',
      contentVersion,
      displayName: 'Scripture Signals',
      licenseSpdx: 'LicenseRef-PublicDomain',
      attributionText: STUDY_SIGNALS_ATTRIBUTION,
      builtAt,
    },
    sources: [
      {
        sourceId: CLARKE_SOURCE_ID,
        title: 'A Collection of the Promises of Scripture, under their Proper Heads',
        compiler: 'Samuel Clarke (1684–1750)',
        edition: 'Boston: Munroe & Francis, 1803 (headings per Tom Stewart, Precious Bible Promises, 2009)',
        license: 'Public Domain',
        attributionText: "From Samuel Clarke's Collection of the Promises of Scripture (1803).",
        sourceUrl: 'https://archive.org/details/collectionofprom01clar',
      },
      {
        sourceId: SCRIPTURE_SOURCE_ID,
        title: 'Passages named in Scripture',
        compiler: 'Scripture',
        edition: 'Defined by the biblical text',
        license: 'Public Domain',
        attributionText: 'A passage defined by the text of Scripture itself.',
      },
    ],
    headings: clarke.headings.map((heading) => ({ ...heading, sourceId: CLARKE_SOURCE_ID })),
    signals: clarke.entries.flatMap((entry) =>
      entry.ranges.map((range) => ({
        category: 'PROMISE' as const,
        startVerseId: range.start,
        endVerseId: range.end,
        sourceId: CLARKE_SOURCE_ID,
        headingId: entry.headingId,
        entrySeq: entry.entrySeq,
        sourceLocator: entry.citation,
      })),
    ),
    collections: scriptureCollections(),
  };
}

/** Add Spurgeon's daily promises (FR-505) to a signals source. */
export function withFaithsCheckbook(source: StudySignalsPackSource, spurgeon: SpurgeonParseResult): StudySignalsPackSource {
  return {
    ...source,
    sources: [
      ...source.sources,
      {
        sourceId: SPURGEON_SOURCE_ID,
        title: "Faith's Checkbook",
        compiler: 'C. H. Spurgeon (1834–1892)',
        edition: '1888 (The Cheque Book of the Bank of Faith); text digitized by the Christian Classics Ethereal Library',
        license: 'Public Domain',
        attributionText: "From C. H. Spurgeon's Faith's Checkbook (1888).",
        sourceUrl: 'https://www.ccel.org/ccel/spurgeon/checkbook',
      },
    ],
    // One passage per day; "Rev. 22:3, 4" is already merged into a single range by the parser.
    dailyPromises: spurgeon.entries.map((entry) => ({
      sourceId: SPURGEON_SOURCE_ID,
      month: entry.month,
      day: entry.day,
      title: entry.title,
      startVerseId: entry.ranges[0]?.start ?? 0,
      endVerseId: entry.ranges[entry.ranges.length - 1]?.end ?? 0,
      reflection: entry.reflection,
    })),
  };
}

const NAVE_GROUPS = { COMMAND: 'Commands', WARNING: 'Warnings', WISDOM: 'Wisdom', PROMISE: 'Promises' } as const;

/**
 * Add Nave's commands, warnings and wisdom (owner-approved topics) and the 613 commandments
 * collection. Both come through BibleData (CC BY 4.0), so the pack becomes CC-BY-4.0.
 */
export function withBibleData(
  source: StudySignalsPackSource,
  nave: NaveParseResult | undefined,
  commandments: Commandment[] | undefined,
): StudySignalsPackSource {
  const next: StudySignalsPackSource = {
    ...source,
    metadata: {
      ...source.metadata,
      licenseSpdx: 'CC-BY-4.0',
      attributionText: `${source.metadata.attributionText} ${BIBLEDATA_ATTRIBUTION}`,
    },
    sources: [...source.sources],
    headings: [...source.headings],
    signals: [...source.signals],
    collections: [...(source.collections ?? [])],
  };
  let entrySeq = Math.max(0, ...source.signals.map((signal) => signal.entrySeq));

  if (nave !== undefined) {
    next.sources.push({
      sourceId: NAVE_SOURCE_ID,
      title: "Nave's Topical Bible",
      compiler: 'Orville J. Nave (1841–1917)',
      edition: 'Public-domain text as structured by BibleData (Brady Stephenson, CC BY 4.0)',
      license: 'Public Domain (text); CC BY 4.0 (BibleData structure)',
      attributionText: "From Nave's Topical Bible, via BibleData (Brady Stephenson, CC BY 4.0).",
      sourceUrl: 'https://github.com/BradyStephenson/bible-data',
    });
    const parents = new Map<string, string>();
    const childOrder = new Map<string, number>();
    for (const group of nave.groups) {
      const category = group.selection.category;
      let parentId = parents.get(category);
      if (parentId === undefined) {
        parentId = `${NAVE_SOURCE_ID}:${category.toLowerCase()}`;
        parents.set(category, parentId);
        next.headings.push({ headingId: parentId, sourceId: NAVE_SOURCE_ID, title: NAVE_GROUPS[category], sortOrder: parents.size });
      }
      const order = (childOrder.get(parentId) ?? 0) + 1;
      childOrder.set(parentId, order);
      const headingId = `${parentId}.${order}`;
      next.headings.push({ headingId, sourceId: NAVE_SOURCE_ID, parentId, title: group.selection.title, sortOrder: order });
      for (const range of group.ranges) {
        entrySeq += 1;
        next.signals.push({
          category,
          startVerseId: range.start,
          endVerseId: range.end,
          sourceId: NAVE_SOURCE_ID,
          headingId,
          entrySeq,
          sourceLocator: `Nave: ${group.naveLabel}`,
        });
      }
    }
  }

  if (commandments !== undefined) {
    next.sources.push({
      sourceId: COMMANDMENTS_613_SOURCE_ID,
      title: 'The 613 Commandments of the Torah',
      compiler: "Moses Maimonides' enumeration (Sefer HaMitzvot), as structured by BibleData",
      edition: 'BibleData-Commandments (Brady Stephenson, CC BY 4.0)',
      license: 'CC BY 4.0',
      attributionText: "Maimonides' enumeration of the 613 commandments, via BibleData (Brady Stephenson, CC BY 4.0).",
      sourceUrl: 'https://github.com/BradyStephenson/bible-data',
    });
    next.collections!.push({
      collectionId: 'commandments_613',
      title: 'The 613 Commandments of the Torah',
      sourceId: COMMANDMENTS_613_SOURCE_ID,
      sortOrder: (source.collections?.length ?? 0) + 1,
      items: commandments.map((c) => ({
        startVerseId: c.range.start,
        endVerseId: c.range.end,
        label: `${c.number}. ${c.concept} (${c.positive ? 'positive' : 'negative'})`,
      })),
    });
  }
  return next;
}

/** Every verse id in a stored Free Use Bible API translation (`*.helloao-complete-json.json.gz`). */
export function verseIdsFromHelloao(path: string): number[] {
  const bytes = readFileSync(path);
  const json = JSON.parse((path.endsWith('.gz') ? gunzipSync(bytes) : bytes).toString('utf8')) as {
    books: { order: number; chapters: { chapter: { number: number; content: { type: string; number?: number }[] } }[] }[];
  };
  const ids: number[] = [];
  for (const book of json.books) {
    if (book.order > 66) continue;
    for (const { chapter } of book.chapters) {
      for (const item of chapter.content) {
        if (item.type === 'verse' && item.number !== undefined) ids.push(book.order * 1_000_000 + chapter.number * 1_000 + item.number);
      }
    }
  }
  return ids;
}

/** One split verse for the owner's review: its parts, its context and the "For me" draft. */
export interface PartsReviewRow {
  translationCode: string;
  verseId: number;
  text: string;
  rule: string;
  parts: ClassifiedPart[];
  context: PassageContextInput | null;
  draft: string | null;
}

export interface SignalPartsConfig {
  contexts: readonly PassageContextInput[];
  overrides: Readonly<Record<string, PartOverride>>;
}

/** Translations whose wording the "For me" drafts start from, best first (modern English first). */
const DRAFT_TRANSLATIONS = ['WEB', 'BSB'];

/**
 * Split single-verse promises into parts (approved rule, `datasets/conditions.ts`), classify each
 * part's party and role (`datasets/signal-parts.ts`), computed on the exact verse text of each
 * built translation pack so the app's character offsets always match what it shows. Returns the
 * rows for the owner's review and one "For me" draft row per verse.
 */
export function withParts(
  source: StudySignalsPackSource,
  translationPackPaths: readonly string[],
  config: SignalPartsConfig,
): { source: StudySignalsPackSource; rows: PartsReviewRow[]; drafts: ReadingRow[] } {
  const rows: PartsReviewRow[] = [];
  const byVerse = new Map<number, SignalPartsInput[]>();
  const wanted = new Set(
    source.signals.filter((s) => s.category === 'PROMISE' && s.startVerseId === s.endVerseId).map((s) => s.startVerseId),
  );
  for (const path of translationPackPaths) {
    const db = new DatabaseSync(path, { readOnly: true });
    try {
      const verses = db.prepare('SELECT translation_code AS code, canonical_verse_id AS id, plain_text AS text FROM verses').all() as {
        code: string;
        id: number;
        text: string;
      }[];
      for (const verse of verses) {
        if (!wanted.has(verse.id)) continue;
        const split = splitCondition(verse.text);
        if (split === null) continue;
        const override = config.overrides[String(verse.id)];
        const parts = classifyParts(verse.text, split, override);
        if (parts === null) continue;
        const rule = override?.roles !== undefined ? 'OVERRIDE' : split.rule;
        const context = contextFor(verse.id, config.contexts);
        const godVoice = context !== null && /^(?:God|Jesus)\b/.test(context.contextLine);
        rows.push({
          translationCode: verse.code,
          verseId: verse.id,
          text: verse.text,
          rule,
          parts,
          context,
          draft: draftReading(verse.text, parts, context, { godVoice }),
        });
        const list = byVerse.get(verse.id) ?? [];
        list.push({ translationCode: verse.code, verseId: verse.id, rule, parts });
        byVerse.set(verse.id, list);
      }
    } finally {
      db.close();
    }
  }
  const signals = source.signals.map((signal) =>
    signal.category === 'PROMISE' && signal.startVerseId === signal.endVerseId && byVerse.has(signal.startVerseId)
      ? { ...signal, parts: byVerse.get(signal.startVerseId) }
      : signal,
  );

  const drafts: ReadingRow[] = [];
  for (const verseId of [...new Set(rows.map((r) => r.verseId))].sort((a, b) => a - b)) {
    const candidates = rows.filter((r) => r.verseId === verseId);
    const best =
      DRAFT_TRANSLATIONS.map((code) => candidates.find((r) => r.translationCode === code && r.draft !== null)).find((r) => r !== undefined);
    const draft = best?.draft ?? '';
    const context = (best ?? candidates[0]!).context;
    drafts.push({
      startVerseId: verseId,
      endVerseId: verseId,
      reference: formatCanonicalRange(verseId, verseId),
      reach: context?.reach ?? 'DIRECT',
      status: draft === '' ? 'write' : 'draft',
      reading: draft,
      draft,
      draftedBy: 'rule',
      basedOn: '',
    });
  }
  return { source: { ...source, signals }, rows, drafts };
}

/** The curated passage table (`data/passage-contexts.json`): book defaults plus specific passages. */
export function loadPassageContexts(json: string): PassageContextInput[] {
  const data = JSON.parse(json) as {
    books: { book: number; contextLine: string; humanLabel: string; reach: PassageContextInput['reach'] }[];
    passages: PassageContextInput[];
  };
  return [
    ...data.books.map((b) => ({
      startVerseId: b.book * 1_000_000 + 1_001,
      // Psalm 119:176 is the longest chapter and verse; Revelation 22:21 the last verse of all.
      endVerseId: Math.min(b.book * 1_000_000 + 150_176, 66_022_021),
      contextLine: b.contextLine,
      humanLabel: b.humanLabel,
      reach: b.reach,
    })),
    ...data.passages.map((p) => ({
      startVerseId: p.startVerseId,
      endVerseId: p.endVerseId,
      contextLine: p.contextLine,
      humanLabel: p.humanLabel,
      reach: p.reach,
    })),
  ];
}

/** One line per split verse for the owner's review. */
export function partsReviewCsv(rows: readonly PartsReviewRow[]): string {
  const cell = (value: string): string => `"${value.replace(/"/g, '""')}"`;
  const header =
    'translation,verse_id,reference,context,human_label,reach,rule,part1_party,part1_role,part1_text,part2_party,part2_role,part2_text,for_me_draft';
  const lines = rows.map((row) => {
    const texts: string[] = [];
    let from = 0;
    for (const part of row.parts) {
      const to = part.endChar ?? row.text.length;
      texts.push(row.text.slice(from, to).trim());
      from = to;
    }
    const partCells = row.parts.slice(0, 2).flatMap((part, i) => [part.party, part.role, texts[i] ?? '']);
    return [
      row.translationCode,
      String(row.verseId),
      formatCanonicalRange(row.verseId, row.verseId),
      row.context?.contextLine ?? '',
      row.context?.humanLabel ?? '',
      row.context?.reach ?? '',
      row.rule,
      ...partCells,
      row.draft ?? '',
    ]
      .map(cell)
      .join(',');
  });
  return [header, ...lines].join('\n') + '\n';
}

export interface SignalsSourceFiles {
  /** Built translation packs whose verse text the conditional splits are computed on. */
  conditionPacks?: string[];
  /** The curated passage table (`data/passage-contexts.json`). */
  contextsJson?: string;
  /** Per-verse split corrections (`data/signal-parts-overrides.json`). */
  overridesJson?: string;
  /** The owner's "For me" readings (`data/signal-readings.csv`); only approved rows ship. */
  readingsCsv?: string;
  /** First lines for "A prayer to begin" (`data/opening-lines.csv`); only approved rows ship. */
  openingsCsv?: string;
  /** FR-503 circumstance table (`data/circumstances.json`). */
  circumstancesJson?: string;
  clarkeHtml: string;
  spurgeonText?: string;
  naveCsv?: string;
  commandmentsCsv?: string;
  /** A Protestant verse list (helloao JSON) for Nave's whole-chapter references. */
  versesJson?: string;
}

export function studySignalsSourceFromFiles(
  files: SignalsSourceFiles,
  contentVersion: string,
  builtAt: string,
): {
  source: StudySignalsPackSource;
  unresolved: string[];
  partRows: PartsReviewRow[];
  readings: ReadingRow[];
  /** `draft` / `approved` when a circumstance table was applied, else null. */
  circumstanceStatus: string | null;
} {
  const clarke = parseClarkePromises(readFileSync(files.clarkeHtml, 'utf8'));
  let source = studySignalsSourceFromClarke(clarke, contentVersion, builtAt);
  const unresolved = clarke.unresolved.map((miss) => `Clarke ${miss.heading}: ${miss.citation} (${miss.reason})`);
  if (files.spurgeonText !== undefined) {
    const spurgeon = parseFaithsCheckbook(readFileSync(files.spurgeonText, 'utf8'));
    const split = spurgeon.entries.filter((entry) => entry.ranges.length > 1);
    if (split.length > 0) {
      unresolved.push(...split.map((entry) => `Spurgeon ${entry.month}/${entry.day}: "${entry.citation}" spans separate passages`));
    }
    unresolved.push(...spurgeon.unresolved.map((miss) => `Spurgeon ${miss.date}: ${miss.citation} (${miss.reason})`));
    source = withFaithsCheckbook(source, spurgeon);
  }
  let nave: NaveParseResult | undefined;
  if (files.naveCsv !== undefined) {
    if (files.versesJson === undefined) throw packSourceInvalid('--nave needs --verses <translation.json.gz> for chapter lengths.');
    nave = parseNaveSignals(readFileSync(files.naveCsv, 'utf8'), chapterExtents(verseIdsFromHelloao(files.versesJson)));
    unresolved.push(...nave.unresolved.map((miss) => `Nave ${miss.topic}: ${miss.reference} (${miss.reason})`));
  }
  const commandments = files.commandmentsCsv === undefined ? undefined : parseCommandments613(readFileSync(files.commandmentsCsv, 'utf8'));
  if (nave !== undefined || commandments !== undefined) source = withBibleData(source, nave, commandments);
  const contexts = files.contextsJson === undefined ? [] : loadPassageContexts(readFileSync(files.contextsJson, 'utf8'));
  if (contexts.length > 0) source = { ...source, passageContexts: contexts };
  const overrides =
    files.overridesJson === undefined
      ? {}
      : (JSON.parse(readFileSync(files.overridesJson, 'utf8')) as { verses: Record<string, PartOverride> }).verses;
  let partRows: PartsReviewRow[] = [];
  let readings: ReadingRow[] = files.readingsCsv === undefined ? [] : parseReadingsCsv(readFileSync(files.readingsCsv, 'utf8'));
  if ((files.conditionPacks ?? []).length > 0) {
    const result = withParts(source, files.conditionPacks ?? [], { contexts, overrides });
    source = result.source;
    partRows = result.rows;
    readings = mergeReadings(readings, result.drafts);
  }
  const approved = readings.filter((r) => r.status === 'approved');
  if (approved.length > 0) {
    source = {
      ...source,
      readings: approved.map((r) => ({ startVerseId: r.startVerseId, endVerseId: r.endVerseId, reach: r.reach, reading: r.reading })),
    };
  }
  if (files.openingsCsv !== undefined) {
    const openings = parseOpeningsCsv(readFileSync(files.openingsCsv, 'utf8'))
      .filter((o) => o.status === 'approved')
      .map((o) => ({ startVerseId: o.startVerseId, endVerseId: o.endVerseId, opening: o.opening, ...(o.closing === '' ? {} : { closing: o.closing }) }));
    source = { ...source, openings };
  }
  let circumstanceStatus: string | null = null;
  if (files.circumstancesJson !== undefined) {
    const table = parseCircumstanceTable(readFileSync(files.circumstancesJson, 'utf8'));
    source = withCircumstances(source, table);
    circumstanceStatus = table.status;
  }
  return { source, unresolved, partRows, readings, circumstanceStatus };
}
