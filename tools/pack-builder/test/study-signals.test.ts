// Phase 4 — Scripture Signals pack ETL (A2 FR-501–FR-503, B4 pack type 5, SIG-SRC, B5 §4.4).

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, describe, expect, it } from 'vitest';

import { parseClarkePromises } from '../src/datasets/clarke';
import { parseReferenceList } from '../src/datasets/references';
import { DatabaseSync } from '../src/node-sqlite';
import { studySignalsSourceFromClarke } from '../src/signals-source';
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
    expect(stats).toEqual({ sourceCount: 2, headingCount: 7, signalCount: 4, collectionCount: 4, dailyPromiseCount: 0 });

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
