// Phase 4 — Scripture Signals pack ETL (A2 FR-501–FR-503, B4 pack type 5, SIG-SRC, B5 §4.4).

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, describe, expect, it } from 'vitest';

import { withCircumstances } from '../src/datasets/circumstances';
import { parseClarkePromises } from '../src/datasets/clarke';
import { parseCommandments613 } from '../src/datasets/commandments';
import { splitCondition } from '../src/datasets/conditions';
import { parseNaveSignals } from '../src/datasets/nave';
import { parseReferenceList } from '../src/datasets/references';
import {
  classifyParts,
  contextFor,
  draftReading,
  mergeReadings,
  parseOpeningsCsv,
  parseReadingsCsv,
  readingsCsv,
  type PassageContextInput,
  type ReadingRow,
} from '../src/datasets/signal-parts';
import { parseFaithsCheckbook } from '../src/datasets/spurgeon';
import { DatabaseSync } from '../src/node-sqlite';
import { loadPassageContexts, partsReviewCsv, studySignalsSourceFromClarke, withBibleData, withFaithsCheckbook } from '../src/signals-source';
import { buildStudySignalsPackDatabase, type StudySignalsPackSource } from '../src/study-signals-pack';

const tmpRoot = mkdtempSync(join(tmpdir(), 'bw-signals-etl-'));
afterAll(() => rmSync(tmpRoot, { recursive: true, force: true }));

let counter = 0;
const freshPath = (): string => join(tmpRoot, `signals-${(counter += 1)}.sqlite`);

/** Builder errors are canonical AppErrors; the reason is in `internalDetail`. */
function expectRejected(build: () => unknown, detail: RegExp): void {
  let thrown: unknown;
  try {
    build();
  } catch (error) {
    thrown = error;
  }
  expect((thrown as { internalDetail?: string } | undefined)?.internalDetail).toMatch(detail);
}

describe('parseReferenceList', () => {
  it('reads single verses, ranges and verse lists', () => {
    expect(parseReferenceList('Psalm 121:1-8')).toEqual([{ start: 19_121_001, end: 19_121_008 }]);
    expect(parseReferenceList('Isaiah 43:2, 3')).toEqual([{ start: 23_043_002, end: 23_043_003 }]);
    expect(parseReferenceList('1Corinthians 15:55, 57')).toEqual([
      { start: 46_015_055, end: 46_015_055 },
      { start: 46_015_057, end: 46_015_057 },
    ]);
  });

  it('handles numbered books, chapter-crossing ranges and later parts', () => {
    expect(parseReferenceList('1 Samuel 2:30')).toEqual([{ start: 9_002_030, end: 9_002_030 }]);
    expect(parseReferenceList('Isaiah 52:13-53:12')).toEqual([{ start: 23_052_013, end: 23_053_012 }]);
    expect(parseReferenceList('Ezekiel 18:21-23; 30-32')).toEqual([
      { start: 26_018_021, end: 26_018_023 },
      { start: 26_018_030, end: 26_018_032 },
    ]);
    expect(parseReferenceList('Psalm 1:2; Proverbs 3:6')).toEqual([
      { start: 19_001_002, end: 19_001_002 },
      { start: 20_003_006, end: 20_003_006 },
    ]);
  });

  it('reads single-chapter books without a chapter', () => {
    expect(parseReferenceList('Jude 24, 25')).toEqual([{ start: 65_001_024, end: 65_001_025 }]);
  });

  it('refuses what it cannot read with certainty', () => {
    expect(() => parseReferenceList('Psalm 23')).toThrow();
    expect(() => parseReferenceList('Hezekiah 3:4')).toThrow();
    expect(() => parseReferenceList('Psalm 5:9-3')).toThrow();
  });
});

const CLARKE_FIXTURE = `
<html><body>
PART ONE<BR>BLESSINGS<BR><BR>CHAPTER 1<BR>TABLE OF CONTENTS COPY<BR>
PART ONE<BR>
BLESSINGS PROMISED TO BELIEVERS<BR><BR>
CHAPTER 1<BR>PROMISES OF TEMPORAL BLESSINGS<BR>
<A NAME="Direction"></A><B>7. DIRECTION</B> <A HREF="#T">(Table of Contents)</A><BR><BR>
&quot;The steps of a good man are ordered by the LORD&quot; (Psalm 37:23).<BR><BR>
&quot;In all thy ways acknowledge him, and he shall direct thy paths&quot;
(Proverbs 3:6).<BR><BR>
<B>LONG LIFE</B><BR><BR>
&quot;With long life will I satisfy him&quot; (Psalm 91:16).<BR><BR>
&quot;An unreadable one&quot; (Psalm 23).<BR><BR>
PART TWO<BR>PROMISES FOR THE EXERCISE OF DUTIES<BR><BR>
CHAPTER 1<BR>IN THE FULFILLMENT OF DUTY TOWARD GOD<BR><BR>
1. TO FAITH IN CHRIST<BR><BR>
&quot;He that believeth on the Son hath everlasting life&quot; (John 3:36).<BR><BR>
APPENDIX: The Original Introduction<BR>
&quot;Not a promise&quot; (John 1:1).<BR>
</body></html>`;

describe('parseClarkePromises', () => {
  const result = parseClarkePromises(CLARKE_FIXTURE);

  it('skips the tables of contents and keeps the heading hierarchy', () => {
    expect(result.headings.map((h) => [h.headingId, h.title])).toEqual([
      ['clarke:p1', 'Blessings Promised to Believers'],
      ['clarke:p1.c1', 'Promises of Temporal Blessings'],
      ['clarke:p1.c1.s7', 'Direction'],
      ['clarke:p1.c1.s7.u1', 'Long Life'],
      ['clarke:p2', 'Promises for the Exercise of Duties'],
      ['clarke:p2.c1', 'In the Fulfillment of Duty Toward God'],
      ['clarke:p2.c1.s1', 'To Faith in Christ'],
    ]);
  });

  it('keeps references, not verse text, and stops at the appendix', () => {
    expect(result.entries.map((e) => [e.headingId, e.citation])).toEqual([
      ['clarke:p1.c1.s7', 'Psalm 37:23'],
      ['clarke:p1.c1.s7', 'Proverbs 3:6'],
      ['clarke:p1.c1.s7.u1', 'Psalm 91:16'],
      ['clarke:p2.c1.s1', 'John 3:36'],
    ]);
    expect(result.entries[1]?.ranges).toEqual([{ start: 20_003_006, end: 20_003_006 }]);
  });

  it('reports a citation it cannot read instead of guessing', () => {
    expect(result.unresolved).toEqual([expect.objectContaining({ citation: 'Psalm 23', heading: 'Long Life' })]);
  });
});

describe('buildStudySignalsPackDatabase', () => {
  const source = (): StudySignalsPackSource =>
    studySignalsSourceFromClarke(parseClarkePromises(CLARKE_FIXTURE), '0.0.1-test', '2026-11-28T00:00:00Z');

  it('builds a verified pack where every signal names its source', () => {
    const path = freshPath();
    const stats = buildStudySignalsPackDatabase(source(), path);
    expect(stats).toEqual({ sourceCount: 2, headingCount: 7, signalCount: 4, collectionCount: 6, dailyPromiseCount: 0, splitCount: 0, contextCount: 0, readingCount: 0, openingCount: 0, circumstanceCount: 0 });

    const db = new DatabaseSync(path);
    try {
      const hit = db
        .prepare(
          `SELECT v.category, h.title, s.attribution_text AS credit FROM verse_signals v
             JOIN signal_headings h USING (heading_id) JOIN signal_sources s ON s.source_id = v.source_id
            WHERE ? BETWEEN v.start_verse_id AND v.end_verse_id`,
        )
        .get(20_003_006) as { category: string; title: string; credit: string };
      expect(hit).toEqual({ category: 'PROMISE', title: 'Direction', credit: expect.stringContaining('Clarke') });
      const beatitudes = db
        .prepare("SELECT COUNT(*) AS n FROM signal_collection_items WHERE collection_id = 'beatitudes'")
        .get() as { n: number };
      expect(beatitudes.n).toBe(10);
    } finally {
      db.close();
    }
  });

  it('writes the FR-503 circumstances onto their headings and into the pack', () => {
    const base = source();
    const direction = base.headings.find((h) => h.title === 'Direction')!.headingId;
    const listed = base.signals.find((s) => s.headingId === direction)!;
    const omit = [`${listed.startVerseId}-${listed.endVerseId}`];
    const table = { status: 'draft', circumstances: [{ code: 'GUIDANCE', label: 'unsure of the way', pool: 'GUIDANCE', headings: [direction], omit }] };
    const path = freshPath();
    expect(buildStudySignalsPackDatabase(withCircumstances(base, table), path).circumstanceCount).toBe(1);
    const db = new DatabaseSync(path);
    try {
      expect(db.prepare('SELECT code, label, pool_category, sort_order FROM signal_circumstances').all()).toEqual([
        { code: 'GUIDANCE', label: 'unsure of the way', pool_category: 'GUIDANCE', sort_order: 1 },
      ]);
      expect(db.prepare("SELECT title FROM signal_headings WHERE circumstance = 'GUIDANCE'").all()).toEqual([{ title: 'Direction' }]);
      expect(db.prepare('SELECT heading_id, sort_order FROM signal_circumstance_headings').all()).toEqual([{ heading_id: direction, sort_order: 1 }]);
      expect(db.prepare('SELECT * FROM signal_circumstance_omissions').all()).toEqual([
        { code: 'GUIDANCE', start_verse_id: listed.startVerseId, end_verse_id: listed.endVerseId },
      ]);
    } finally {
      db.close();
    }
  });

  it('rejects a circumstance table that repeats or invents a heading, or names an unknown pool', () => {
    const base = source();
    const direction = base.headings.find((h) => h.title === 'Direction')!.headingId;
    const row = (code: string, headings: string[], pool = 'CUSTOM') => ({ code, label: code.toLowerCase(), pool, headings });
    expectRejected(() => withCircumstances(base, { status: 'draft', circumstances: [row('A', [direction]), row('B', [direction])] }), /in both A and B/);
    expectRejected(() => withCircumstances(base, { status: 'draft', circumstances: [row('A', ['clarke:nope'])] }), /no such heading clarke:nope/);
    expectRejected(() => withCircumstances(base, { status: 'draft', circumstances: [{ ...row('A', [direction]), omit: ['1001001-1001001'] }] }), /does not list 1001001-1001001/);
    expectRejected(
      () => buildStudySignalsPackDatabase(withCircumstances(base, { status: 'draft', circumstances: [row('A', [direction], 'GRIEF')] }), freshPath()),
      /poolCategory "GRIEF"/,
    );
  });

  it('rejects a signal whose source is not declared', () => {
    const bad = source();
    bad.signals[0] = { ...bad.signals[0]!, sourceId: 'invented' };
    expectRejected(() => buildStudySignalsPackDatabase(bad, freshPath()), /not a declared source/);
  });

  it('rejects a pack with no attributed sources', () => {
    const bad = { ...source(), sources: [], headings: [], signals: [], collections: [] };
    expectRejected(() => buildStudySignalsPackDatabase(bad, freshPath()), /attributed source/);
  });

  it('rejects an unknown category and a heading from another source', () => {
    const badCategory = source();
    badCategory.signals[0] = { ...badCategory.signals[0]!, category: 'ADVICE' as never };
    expectRejected(() => buildStudySignalsPackDatabase(badCategory, freshPath()), /category/);

    const badHeading = source();
    badHeading.signals[0] = { ...badHeading.signals[0]!, sourceId: 'scripture' };
    expectRejected(() => buildStudySignalsPackDatabase(badHeading, freshPath()), /not a heading of source/);
  });

  it('rejects a backwards verse range', () => {
    const bad = source();
    bad.signals[0] = { ...bad.signals[0]!, startVerseId: 20_003_007, endVerseId: 20_003_006 };
    expectRejected(() => buildStudySignalsPackDatabase(bad, freshPath()), /precedes/);
  });
});

const CHECKBOOK_FIXTURE = `
                           INDEX OF BIBLE VERSES USED

   Gen. 3:15 -- Jan. 1

   Rom. 16:20 -- Jan. 2

   Ps. 91:14 -- May 15
     __________________________________________________________________

                              THE MONTH OF JANUARY

   Jan. 1

  THE BIBLE'S FIRST PROMISE

   "And I will put enmity between thee and the woman, and between thy seed
   and her seed; it shall bruise thy head, and thou shalt bruise his
   heel." Gen. 3:15

   This is the first promise to fallen man.
   It contains the whole gospel.

   Second paragraph.

   Jan. 2

  CONQUEST TO VICTORY

   "And the God of peace shall bruise Satan under your feet shortly." Rom.
   16:20

   This promise follows well upon that of yesterday.
     __________________________________________________________________

                              THE MONTH OF MAY

   May 15

  GOD'S HIGH PLACES

   "I will set him on high because he hath known my name Ps. 91:14

   An unbalanced quotation mark in the source; -- yes.
     __________________________________________________________________

                                    Indexes
     __________________________________________________________________

Index of Scripture References

   Genesis

   [1]3:15
`;

describe('parseFaithsCheckbook', () => {
  const result = parseFaithsCheckbook(CHECKBOOK_FIXTURE);

  it('reads each day: title, promise reference and verbatim reflection', () => {
    expect(result.entries.map((e) => [e.month, e.day, e.title, e.citation])).toEqual([
      [1, 1, "THE BIBLE'S FIRST PROMISE", 'Gen. 3:15'],
      [1, 2, 'CONQUEST TO VICTORY', 'Rom. 16:20'],
      [5, 15, "GOD'S HIGH PLACES", 'Ps. 91:14'],
    ]);
    expect(result.entries[0]?.ranges).toEqual([{ start: 1_003_015, end: 1_003_015 }]);
    expect(result.entries[0]?.reflection).toBe('This is the first promise to fallen man. It contains the whole gospel.\n\nSecond paragraph.');
    expect(result.unresolved).toEqual([]);
  });

  it('ends the last day before the indexes CCEL appends', () => {
    expect(result.entries.at(-1)?.reflection).toBe('An unbalanced quotation mark in the source; — yes.');
  });

  it("parses Spurgeon's own index so entries can be cross-checked", () => {
    expect(result.index.get('1-2')).toEqual(['Rom. 16:20']);
    for (const entry of result.entries) {
      const listed = result.index.get(`${entry.month}-${entry.day}`) ?? [];
      expect(listed.map((c) => parseReferenceList(c))).toContainEqual(entry.ranges);
    }
  });

  it('adds one daily promise per day to the pack, credited to Spurgeon', () => {
    const base = studySignalsSourceFromClarke(parseClarkePromises(CLARKE_FIXTURE), '0.0.2-test', '2026-11-28T00:00:00Z');
    const path = freshPath();
    const stats = buildStudySignalsPackDatabase(withFaithsCheckbook(base, result), path);
    expect(stats.dailyPromiseCount).toBe(3);
    const db = new DatabaseSync(path);
    try {
      const row = db
        .prepare(
          `SELECT d.title, d.start_verse_id AS verse, s.attribution_text AS credit FROM daily_promises d
             JOIN signal_sources s USING (source_id) WHERE d.month = 5 AND d.day = 15`,
        )
        .get() as { title: string; verse: number; credit: string };
      expect(row).toEqual({ title: "GOD'S HIGH PLACES", verse: 19_091_014, credit: expect.stringContaining('Spurgeon') });
    } finally {
      db.close();
    }
  });
});

describe('Nave chapters and USFM codes', () => {
  const extents = new Map([
    ['2:28', 43],
    ['2:29', 46],
    ['13:6', 81],
    ['13:24', 31],
  ]);

  it('reads USFM codes and whole chapters when chapter lengths are known', () => {
    expect(parseReferenceList('EXO 28', { chapterExtents: extents })).toEqual([{ start: 2_028_001, end: 2_028_043 }]);
    expect(parseReferenceList('EXO 28; 29', { bareNumbersAfterSemicolon: 'chapters', chapterExtents: extents })).toEqual([
      { start: 2_028_001, end: 2_028_043 },
      { start: 2_029_001, end: 2_029_046 },
    ]);
    expect(parseReferenceList('1CH 6:3-15,50-53; 24', { bareNumbersAfterSemicolon: 'chapters', chapterExtents: extents })).toEqual([
      { start: 13_006_003, end: 13_006_015 },
      { start: 13_006_050, end: 13_006_053 },
      { start: 13_024_001, end: 13_024_031 },
    ]);
    expect(parseReferenceList('JHN 13:34,35')).toEqual([{ start: 43_013_034, end: 43_013_035 }]);
  });
});

const NAVE_FIXTURE = [
  'section,subject,entry',
  'C,COMMANDMENTS,"-General scriptures concerning EXO 20:3-17',
  '-PRECEPTS OF JESUS. EXPLICITLY STATED MAT 5:16; JHN 13:34,35',
  '     -See DECALOGUE',
  '-OTHER APOSTLES',
  '          -PRECEPTS OF, EXPLICITLY STATED JAS 1:19; Jude 1:3,4"',
  'W,WISDOM,"-SPIRITUAL',
  '     -UNCLASSIFIED SCRIPTURES RELATING TO JOB 28:12-28',
  '-SPIRITUAL, FROM GOD EXO 4:11,12"',
].join('\n');

describe('parseNaveSignals', () => {
  const selections = [
    { subject: 'COMMANDMENTS', path: ['PRECEPTS OF JESUS'], category: 'COMMAND' as const, title: 'Commands of Jesus' },
    { subject: 'COMMANDMENTS', path: ['OTHER APOSTLES', 'PRECEPTS OF'], category: 'COMMAND' as const, title: 'Other apostles' },
    { subject: 'WISDOM', path: ['SPIRITUAL', 'UNCLASSIFIED SCRIPTURES RELATING TO'], category: 'WISDOM' as const, title: 'Spiritual wisdom' },
    { subject: 'WISDOM', path: ['SPIRITUAL, FROM GOD'], category: 'WISDOM' as const, title: 'Wisdom from God' },
  ];
  const result = parseNaveSignals(NAVE_FIXTURE, new Map(), selections);

  it('follows the outline to the approved subtopic only', () => {
    expect(result.groups.map((g) => [g.selection.title, g.ranges])).toEqual([
      ['Commands of Jesus', [{ start: 40_005_016, end: 40_005_016 }, { start: 43_013_034, end: 43_013_035 }]],
      ['Other apostles', [{ start: 59_001_019, end: 59_001_019 }, { start: 65_001_003, end: 65_001_004 }]],
      ['Spiritual wisdom', [{ start: 18_028_012, end: 18_028_028 }]],
      ['Wisdom from God', [{ start: 2_004_011, end: 2_004_012 }]],
    ]);
    expect(result.unresolved).toEqual([]);
  });

  it('refuses a topic that is not in the data', () => {
    expectRejected(
      () => parseNaveSignals(NAVE_FIXTURE, new Map(), [{ subject: 'COMMANDMENTS', path: ['NOT THERE'], category: 'COMMAND', title: 'x' }]),
      /not found/,
    );
  });
});

describe('parseCommandments613 and withBibleData', () => {
  const header = 'commandment_number,commandment_concept,commandment_polarity,reference_id';
  const rows = Array.from({ length: 613 }, (_, i) => `${i + 1},Concept ${i + 1},${i < 248 ? 'P' : 'N'},EXO 20:${(i % 17) + 1}`);
  const csv = [header, ...rows, ',,,'].join('\n');

  it('needs exactly 613 commandments and keeps their polarity', () => {
    const list = parseCommandments613(csv);
    expect(list).toHaveLength(613);
    expect(list[0]).toEqual({ number: 1, concept: 'Concept 1', positive: true, citation: 'EXO 20:1', range: { start: 2_020_001, end: 2_020_001 } });
    expectRejected(() => parseCommandments613([header, ...rows.slice(1)].join('\n')), /expected 613/);
  });

  it('adds Nave signals and the 613 collection under a CC BY 4.0 credit that links the licence', () => {
    const base = studySignalsSourceFromClarke(parseClarkePromises(CLARKE_FIXTURE), '0.0.3-test', '2026-11-29T00:00:00Z');
    const nave = parseNaveSignals(NAVE_FIXTURE, new Map(), [
      { subject: 'COMMANDMENTS', path: ['PRECEPTS OF JESUS'], category: 'COMMAND', title: 'Commands of Jesus' },
    ]);
    const source = withBibleData(base, nave, parseCommandments613(csv));
    expect(source.metadata.licenseSpdx).toBe('CC-BY-4.0');
    const path = freshPath();
    const stats = buildStudySignalsPackDatabase(source, path);
    expect(stats.signalCount).toBe(4 + 2);
    const db = new DatabaseSync(path);
    try {
      const command = db
        .prepare("SELECT h.title FROM verse_signals v JOIN signal_headings h USING (heading_id) WHERE v.category = 'COMMAND' AND v.start_verse_id = ?")
        .get(43_013_034) as { title: string };
      expect(command.title).toBe('Commands of Jesus');
      const items = db.prepare("SELECT COUNT(*) AS n FROM signal_collection_items WHERE collection_id = 'commandments_613'").get() as { n: number };
      expect(items.n).toBe(613);
    } finally {
      db.close();
    }
  });
});

describe('splitCondition (your part / his promise)', () => {
  const parts = (text: string): [string, string] | null => {
    const split = splitCondition(text);
    return split === null ? null : [text.slice(0, split.endChar).trim(), text.slice(split.endChar).trim()];
  };

  it('splits an if-clause from its promise', () => {
    expect(parts('If we confess our sins, he is faithful and just to forgive us our sins, and to cleanse us from all unrighteousness.')).toEqual([
      'If we confess our sins,',
      'he is faithful and just to forgive us our sins, and to cleanse us from all unrighteousness.',
    ]);
    expect(parts('If my people, which are called by my name, shall humble themselves, and pray, and seek my face, and turn from their wicked ways; then will I hear from heaven.')?.[1]).toBe(
      'then will I hear from heaven.',
    );
  });

  it('splits a command from the promise that follows it', () => {
    expect(parts('In all thy ways acknowledge him, and he shall direct thy paths.')).toEqual(['In all thy ways acknowledge him,', 'and he shall direct thy paths.']);
    expect(parts('Submit yourselves therefore to God. Resist the devil, and he will flee from you.')?.[1]).toBe('and he will flee from you.');
  });

  it('leaves statements, promises and comparisons whole', () => {
    expect(parts('And I will make with them a covenant of peace, and they shall dwell safely in the wilderness.')).toBeNull();
    expect(parts('As one whom his mother comforts, so I will comfort you.')).toBeNull();
    expect(parts('The LORD is my shepherd; I shall not want.')).toBeNull();
  });

  it('stores the parts of a split with its signal, and the contexts and approved readings', () => {
    const base = studySignalsSourceFromClarke(parseClarkePromises(CLARKE_FIXTURE), '0.0.5-test', '2026-11-29T00:00:00Z');
    const proverbs = base.signals.findIndex((s) => s.startVerseId === 20_003_006);
    base.signals[proverbs] = {
      ...base.signals[proverbs]!,
      parts: [
        {
          translationCode: 'KJV',
          verseId: 20_003_006,
          rule: 'IMPERATIVE_AND_PROMISE',
          parts: [
            { endChar: 32, party: 'HUMAN', role: 'TRUST' },
            { endChar: null, party: 'GOD', role: 'WILL_DO' },
          ],
        },
      ],
    };
    const source: StudySignalsPackSource = {
      ...base,
      passageContexts: [{ startVerseId: 20_001_001, endVerseId: 20_009_018, contextLine: 'A father, to his son', humanLabel: 'You', reach: 'DIRECT' }],
      readings: [{ startVerseId: 20_003_006, endVerseId: 20_003_006, reach: 'DIRECT', reading: 'God promises to direct my paths, as I acknowledge Him in all my ways.' }],
      openings: [{ startVerseId: 20_003_006, endVerseId: 20_003_006, opening: 'Lord, direct my paths.' }],
    };
    const path = freshPath();
    const stats = buildStudySignalsPackDatabase(source, path);
    expect([stats.splitCount, stats.contextCount, stats.readingCount, stats.openingCount]).toEqual([1, 1, 1, 1]);
    const stray = { ...source, openings: [{ startVerseId: 1_001_001, endVerseId: 1_001_001, opening: 'Lord.' }] };
    expectRejected(() => buildStudySignalsPackDatabase(stray, freshPath()), /no signal or daily promise has the range/);
    const db = new DatabaseSync(path, { readOnly: true });
    try {
      expect(db.prepare('SELECT seq, end_char, party, role FROM signal_parts ORDER BY seq').all()).toEqual([
        { seq: 1, end_char: 32, party: 'HUMAN', role: 'TRUST' },
        { seq: 2, end_char: null, party: 'GOD', role: 'WILL_DO' },
      ]);
    } finally {
      db.close();
    }
  });

  it('reads the first lines of the opening prayers', () => {
    const header = 'start_verse_id,end_verse_id,reference,status,opening,closing\n';
    expect(parseOpeningsCsv(`${header}59001005,59001005,James 1:5,draft,"Father, I ask.",\n`)).toEqual([
      { startVerseId: 59_001_005, endVerseId: 59_001_005, reference: 'James 1:5', status: 'draft', opening: 'Father, I ask.', closing: '' },
    ]);
    expect(() => parseOpeningsCsv(`${header}1,1,x,maybe,Lord.,\n`)).toThrow(/approved or draft/);
    expect(() => parseOpeningsCsv(`${header}1,1,x,draft,Lord,\n`)).toThrow(/opening must end a sentence/);
    expect(() => parseOpeningsCsv(`${header}1,1,x,draft,Lord.,Keep me\n`)).toThrow(/closing must end a sentence/);
  });

  it('rejects a role that does not belong to its party', () => {
    const base = studySignalsSourceFromClarke(parseClarkePromises(CLARKE_FIXTURE), '0.0.5-test', '2026-11-29T00:00:00Z');
    const proverbs = base.signals.findIndex((s) => s.startVerseId === 20_003_006);
    base.signals[proverbs] = {
      ...base.signals[proverbs]!,
      parts: [
        {
          translationCode: 'KJV',
          verseId: 20_003_006,
          rule: 'IMPERATIVE_AND_PROMISE',
          parts: [
            { endChar: 32, party: 'GOD', role: 'TRUST' },
            { endChar: null, party: 'GOD', role: 'WILL_DO' },
          ],
        },
      ],
    };
    expectRejected(() => buildStudySignalsPackDatabase(base, freshPath()), /does not belong to party "GOD"/);
  });
});

describe('signal parts, contexts and "For me" readings', () => {
  const PROV = 'In all your ways acknowledge him, and he will make your paths straight.';
  const CHRON =
    'if my people who are called by my name will humble themselves, pray, seek my face, and turn from their wicked ways; then I will hear from heaven, will forgive their sin, and will heal their land.';
  const direct: PassageContextInput = { startVerseId: 20_001_001, endVerseId: 20_009_018, contextLine: 'A father, to his son', humanLabel: 'You', reach: 'DIRECT' };
  const shared: PassageContextInput = {
    startVerseId: 14_007_012,
    endVerseId: 14_007_022,
    contextLine: 'God, to Solomon, by night, after the temple was dedicated',
    humanLabel: 'His people',
    reach: 'SHARED',
  };

  it('names the parties and roles of a split', () => {
    const split = splitCondition(PROV)!;
    expect(classifyParts(PROV, split)?.map((p) => `${p.party}:${p.role}`)).toEqual(['HUMAN:DO', 'GOD:WILL_DO']);
    expect(classifyParts('When my father and my mother forsake me, then the LORD will take me up.', { endChar: 41, rule: 'IF_CLAUSE' })?.[0]?.role).toBe('WHEN');
    const romans = 'For if, when we were enemies, we were reconciled to God by the death of his Son, much more, being reconciled, we shall be saved by his life.';
    expect(classifyParts(romans, { endChar: 107, rule: 'IF_CLAUSE' })?.map((p) => p.role)).toEqual(['HAS_DONE', 'WILL_DO']);
  });

  it('follows an owner override: excluded, or roles set by hand', () => {
    const split = splitCondition(PROV)!;
    expect(classifyParts(PROV, split, { exclude: true, reason: 'test' })).toBeNull();
    expect(classifyParts(PROV, split, { roles: ['TRUST', 'WILL_DO'], reason: 'test' })?.[0]?.role).toBe('TRUST');
  });

  it('takes the most specific passage context', () => {
    const contexts = loadPassageContexts(
      JSON.stringify({
        books: [{ book: 20, contextLine: "Solomon's proverbs, for every reader", humanLabel: 'You', reach: 'DIRECT' }],
        passages: [direct],
      }),
    );
    expect(contextFor(20_003_006, contexts)?.contextLine).toBe('A father, to his son');
    expect(contextFor(20_016_003, contexts)?.contextLine).toBe("Solomon's proverbs, for every reader");
    expect(contextFor(19_023_001, contexts)).toBeNull();
  });

  it('drafts a first-person reading, God first and the condition after', () => {
    const prov = classifyParts(PROV, splitCondition(PROV)!)!;
    expect(draftReading(PROV, prov, direct, { godVoice: false })).toBe('God promises to make my paths straight, as I in all my ways acknowledge Him.');
    const chron = classifyParts(CHRON, splitCondition(CHRON)!)!;
    expect(draftReading(CHRON, chron, shared, { godVoice: true })).toBe(
      'God promises to hear from heaven, forgive our sin, and heal our land, if we who are called by His name humble ourselves, pray, seek His face, and turn from our wicked ways.',
    );
  });

  it('leaves a reading for a person when the rules cannot write it clearly', () => {
    const truth: PassageContextInput = { ...shared, humanLabel: 'A nation', reach: 'TRUTH' };
    const chron = classifyParts(CHRON, splitCondition(CHRON)!)!;
    expect(draftReading(CHRON, chron, truth, { godVoice: true })).toBeNull();
    const wisdom = 'Don’t forsake her, and she will preserve you.';
    expect(draftReading(wisdom, classifyParts(wisdom, splitCondition(wisdom)!)!, direct, { godVoice: false })).toBeNull();
  });

  it('keeps the owner\'s approved wording when drafts are refreshed', () => {
    const row = (over: Partial<ReadingRow>): ReadingRow => ({
      startVerseId: 20_003_006,
      endVerseId: 20_003_006,
      reference: 'Proverbs 3:6',
      reach: 'DIRECT',
      status: 'draft',
      reading: 'old draft',
      draft: 'old draft',
      draftedBy: 'rule',
      basedOn: '',
      ...over,
    });
    const approved = row({ status: 'approved', reading: 'My wording.' });
    expect(mergeReadings([approved], [row({ reading: 'new draft', draft: 'new draft' })])).toEqual([{ ...approved, draft: 'new draft' }]);
    expect(mergeReadings([row({})], [row({ reading: 'new draft', draft: 'new draft' })])[0]?.reading).toBe('new draft');
    const claude = row({ reading: 'Claude wording.', draftedBy: 'claude', basedOn: 'Proverbs 3:5-6' });
    expect(mergeReadings([claude], [row({ reading: 'new draft', draft: 'new draft' })])).toEqual([{ ...claude, draft: 'new draft' }]);
    const csv = readingsCsv([approved, { ...claude, startVerseId: 20_003_007, endVerseId: 20_003_007 }]);
    expect(parseReadingsCsv(csv)).toEqual([approved, { ...claude, startVerseId: 20_003_007, endVerseId: 20_003_007 }]);
    expect(() => parseReadingsCsv(csv.replace('"approved","My wording."', '"approved",""'))).toThrow(/needs a reading/);
  });

  it('lists each split for review with its parties, roles, context and draft', () => {
    const parts = classifyParts(PROV, splitCondition(PROV)!)!;
    const csv = partsReviewCsv([{ translationCode: 'WEB', verseId: 20_003_006, text: PROV, rule: 'IMPERATIVE_AND_PROMISE', parts, context: direct, draft: 'd' }]);
    expect(csv.split('\n')[1]).toBe(
      '"WEB","20003006","Proverbs 3:6","A father, to his son","You","DIRECT","IMPERATIVE_AND_PROMISE","HUMAN","DO","In all your ways acknowledge him,","GOD","WILL_DO","and he will make your paths straight.","d"',
    );
  });
});
