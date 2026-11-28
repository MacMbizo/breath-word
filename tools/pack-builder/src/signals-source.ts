// Scripture Signals sources (SIG-SRC) → a normalized `StudySignalsPackSource` (A2 FR-501–FR-503).
// Attribution text is fixed here, per B5 §4.4: every signal names its compilation and edition.

import { readFileSync } from 'node:fs';

import { CLARKE_SOURCE_ID, parseClarkePromises, type ClarkeParseResult } from './datasets/clarke';
import { SPURGEON_SOURCE_ID, parseFaithsCheckbook, type SpurgeonParseResult } from './datasets/spurgeon';
import { STUDY_SIGNALS_PACK_ID, type StudySignalsPackSource } from './study-signals-pack';

export const SCRIPTURE_SOURCE_ID = 'scripture';

export const STUDY_SIGNALS_ATTRIBUTION =
  'Promises compiled by Samuel Clarke (1684–1750), A Collection of the Promises of Scripture, under their ' +
  'Proper Heads (Boston: Munroe & Francis, 1803; public domain). Headings as reformatted by Tom Stewart ' +
  '(Precious Bible Promises, 2009, whatsaiththescripture.com). Daily promises and reflections from C. H. Spurgeon, ' +
  "Faith's Checkbook (1888; public domain), text digitized by the Christian Classics Ethereal Library (ccel.org). " +
  'Named collections are passages defined by Scripture.';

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

export interface SignalsSourceFiles {
  clarkeHtml: string;
  spurgeonText?: string;
}

export function studySignalsSourceFromFiles(
  files: SignalsSourceFiles,
  contentVersion: string,
  builtAt: string,
): { source: StudySignalsPackSource; unresolved: string[] } {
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
  return { source, unresolved };
}
