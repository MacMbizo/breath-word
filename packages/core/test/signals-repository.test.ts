// Phase 4 — Scripture Signals repository + marking rules (A2 FR-501–FR-505, D1 §4.7).

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { STUDY_SIGNALS_PACK_DDL } from '../src/content/pack-schema';
import type { VerseSignal } from '../src/domain/types';
import { isAppError } from '../src/errors/AppError';
import type { ReaderRepository } from '../src/repositories/reader-repository';
import { SignalsRepository } from '../src/repositories/signals-repository';
import { createPassagesStore } from '../src/stores/passages-store';
import { createSignalsStore } from '../src/stores/signals-store';
import { computeVerseMarks, countSignalVerses } from '../src/signals/marks';
import { filterPassages } from '../src/signals/passage-list';

import { NodeContentDbAdapter } from './helpers/node-content-db';
import { DatabaseSync } from './helpers/node-sqlite';

const tmpRoot = mkdtempSync(join(tmpdir(), 'bw-signals-'));
const packPath = join(tmpRoot, 'study_signals.sqlite');

beforeAll(() => {
  const db = new DatabaseSync(packPath);
  try {
    db.exec(STUDY_SIGNALS_PACK_DDL);
    db.prepare(
      `INSERT INTO pack_metadata (pack_id, pack_type, schema_version, content_version, display_name, license_spdx, attribution_text, built_at)
       VALUES ('study_signals', 'STUDY_SIGNALS', 1, '0.0.1', 'Scripture Signals', 'CC-BY-4.0', 'Clarke; Nave via BibleData', '2026-11-29T00:00:00Z')`,
    ).run();
    const source = db.prepare(
      'INSERT INTO signal_sources (source_id, title, compiler, edition, license, attribution_text, source_url) VALUES (?, ?, ?, ?, ?, ?, ?)',
    );
    source.run('clarke', 'Promises of Scripture', 'Samuel Clarke', '1803', 'Public Domain', "From Samuel Clarke's Collection (1803).", null);
    source.run('nave', "Nave's Topical Bible", 'Orville J. Nave', 'BibleData', 'CC BY 4.0', "From Nave's Topical Bible.", 'https://example.test');
    source.run('spurgeon_checkbook', "Faith's Checkbook", 'C. H. Spurgeon', '1888', 'Public Domain', 'From Spurgeon.', null);

    const heading = db.prepare(
      'INSERT INTO signal_headings (heading_id, source_id, parent_id, title, sort_order, circumstance) VALUES (?, ?, ?, ?, ?, ?)',
    );
    heading.run('clarke:p1', 'clarke', null, 'Blessings Promised to Believers', 1, null);
    heading.run('clarke:p1.c1', 'clarke', 'clarke:p1', 'Promises of Temporal Blessings', 1, null);
    heading.run('clarke:p1.c1.s7', 'clarke', 'clarke:p1.c1', 'Direction', 7, 'GUIDANCE');
    heading.run('nave:warning', 'nave', null, 'Warnings', 1, null);
    heading.run('nave:warning.1', 'nave', 'nave:warning', 'Warnings against disobedience', 1, null);

    const signal = db.prepare(
      `INSERT INTO verse_signals (category, start_verse_id, end_verse_id, source_id, heading_id, entry_seq, source_locator)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    );
    signal.run('PROMISE', 20_003_006, 20_003_006, 'clarke', 'clarke:p1.c1.s7', 1, 'Proverbs 3:6'); // id 1
    signal.run('PROMISE', 20_003_007, 20_003_008, 'clarke', 'clarke:p1.c1.s7', 2, 'Proverbs 3:7, 8'); // id 2
    signal.run('WARNING', 5_028_015, 5_028_068, 'nave', 'nave:warning.1', 3, 'Nave: DISOBEDIENCE'); // id 3 (54 verses)
    signal.run('PROMISE', 19_037_023, 19_037_023, 'clarke', 'clarke:p1.c1.s7', 4, 'Psalm 37:23'); // id 4

    db.prepare(
      `INSERT INTO signal_parts (signal_id, translation_code, verse_id, seq, end_char, party, role, rule)
       VALUES (1, 'KJV', 20003006, 1, 32, 'HUMAN', 'TRUST', 'IMPERATIVE_AND_PROMISE'),
              (1, 'KJV', 20003006, 2, NULL, 'GOD', 'WILL_DO', 'IMPERATIVE_AND_PROMISE')`,
    ).run();
    db.prepare(
      `INSERT INTO passage_contexts (start_verse_id, end_verse_id, context_line, human_label, reach)
       VALUES (20001001, 20999999, 'Solomon''s proverbs, for every reader', 'You', 'DIRECT'),
              (20001001, 20009018, 'A father, to his son', 'You', 'DIRECT')`,
    ).run();
    db.prepare(
      `INSERT INTO signal_readings (start_verse_id, end_verse_id, reach, reading)
       VALUES (20003006, 20003006, 'DIRECT', 'God promises to direct my paths, as I acknowledge Him in all my ways.')`,
    ).run();
    db.prepare("INSERT INTO signal_openings (start_verse_id, end_verse_id, opening, closing) VALUES (20003006, 20003006, 'Lord, direct my paths.', 'Keep me close to You.'), (19023002, 19023002, 'Lord, lead me.', NULL)").run();

    db.prepare(
      `INSERT INTO signal_circumstances (code, label, pool_category, sort_order)
       VALUES ('GUIDANCE', 'unsure of the way', 'GUIDANCE', 1), ('AFRAID', 'afraid', 'ANXIETY', 2)`,
    ).run();
    heading.run('nave:guide', 'nave', null, 'Guidance', 2, 'GUIDANCE');
    signal.run('PROMISE', 19_037_023, 19_037_023, 'nave', 'nave:guide', 5, 'Psalm 37:23'); // id 5: listed twice for GUIDANCE

    db.prepare("INSERT INTO signal_collections (collection_id, title, source_id, sort_order) VALUES ('beatitudes', 'The Beatitudes', 'clarke', 1)").run();
    db.prepare("INSERT INTO signal_collection_items (collection_id, seq, start_verse_id, end_verse_id, label) VALUES ('beatitudes', 1, 40005003, 40005003, NULL)").run();

    db.prepare(
      `INSERT INTO daily_promises (source_id, month, day, title, start_verse_id, end_verse_id, reflection)
       VALUES ('spurgeon_checkbook', 2, 28, 'A FEBRUARY PROMISE', 19023001, 19023001, 'Reflection text.')`,
    ).run();
  } finally {
    db.close();
  }
});

afterAll(() => rmSync(tmpRoot, { recursive: true, force: true }));

let contentDb: NodeContentDbAdapter;
let repo: SignalsRepository;

beforeEach(async () => {
  contentDb = new NodeContentDbAdapter();
  await contentDb.attachPack('study_signals', packPath);
  repo = new SignalsRepository({ contentDb });
});

afterEach(() => contentDb.close());

describe('SignalsRepository', () => {
  it('returns the signals that touch a chapter, with their heading', async () => {
    const signals = await repo.getChapterSignals(20, 3);
    expect(signals.map((s) => [s.category, s.passageReference, s.headingTitle])).toEqual([
      ['PROMISE', 'Proverbs 3:6', 'Direction'],
      ['PROMISE', 'Proverbs 3:7-8', 'Direction'],
    ]);
  });

  it('builds the card for a verse: heading path, credit, parts, context and the approved reading', async () => {
    const [card] = await repo.getSignalCards(20_003_006, 'KJV');
    expect(card?.headingPath).toEqual(['Blessings Promised to Believers', 'Promises of Temporal Blessings', 'Direction']);
    expect(card?.source.attributionText).toBe("From Samuel Clarke's Collection (1803).");
    expect(card?.parts.map((p) => [p.party, p.role, p.startChar, p.endChar])).toEqual([
      ['HUMAN', 'TRUST', 0, 32],
      ['GOD', 'WILL_DO', 32, null],
    ]);
    expect(card?.context).toEqual({ contextLine: 'A father, to his son', humanLabel: 'You', reach: 'DIRECT' });
    expect(card?.reading?.reading).toBe('God promises to direct my paths, as I acknowledge Him in all my ways.');
    const [bsb] = await repo.getSignalCards(20_003_006, 'BSB');
    expect(bsb?.parts).toEqual([]);
    expect(bsb?.context?.contextLine).toBe('A father, to his son');
    const [psalm] = await repo.getSignalCards(19_037_023, 'KJV');
    expect([psalm?.context, psalm?.reading]).toEqual([null, null]);
  });

  it('lists circumstance headings and the promises under them in source order', async () => {
    const [guidance] = await repo.getCircumstanceHeadings('GUIDANCE');
    expect(guidance?.title).toBe('Direction');
    const promises = await repo.getHeadingSignals('clarke:p1', 'PROMISE');
    expect(promises.map((p) => p.passageReference)).toEqual(['Proverbs 3:6', 'Proverbs 3:7-8', 'Psalms 37:23']);
  });

  it('lists the circumstances with their promise counts, and each promise of a circumstance once', async () => {
    expect(await repo.getCircumstances()).toEqual([
      { code: 'GUIDANCE', label: 'unsure of the way', poolCategory: 'GUIDANCE', sortOrder: 1, promiseCount: 3 },
      { code: 'AFRAID', label: 'afraid', poolCategory: 'ANXIETY', sortOrder: 2, promiseCount: 0 },
    ]);
    const promises = await repo.getCircumstancePromises('GUIDANCE');
    expect(promises.map((p) => [p.passageReference, p.headingTitle])).toEqual([
      ['Proverbs 3:6', 'Direction'],
      ['Proverbs 3:7-8', 'Direction'],
      ['Psalms 37:23', 'Direction'],
    ]);
    expect(await repo.getCircumstancePromises('AFRAID')).toEqual([]);
  });

  it('lists a circumstance in its reviewed heading order, without the passages left out of it', async () => {
    const orderedPath = join(tmpRoot, 'ordered.sqlite');
    const db = new DatabaseSync(orderedPath);
    try {
      db.exec(STUDY_SIGNALS_PACK_DDL);
      db.exec(`
        INSERT INTO signal_sources (source_id, title, compiler, edition, license, attribution_text) VALUES ('c', 't', 'c', 'e', 'PD', 'a');
        INSERT INTO signal_headings (heading_id, source_id, title, sort_order, circumstance) VALUES ('c:1', 'c', 'First in the book', 1, 'LONELY'), ('c:2', 'c', 'First for the reader', 2, 'LONELY');
        INSERT INTO verse_signals (category, start_verse_id, end_verse_id, source_id, heading_id, entry_seq, source_locator)
          VALUES ('PROMISE', 5010018, 5010018, 'c', 'c:1', 1, ''), ('PROMISE', 5031006, 5031006, 'c', 'c:2', 2, ''), ('PROMISE', 18003017, 18003018, 'c', 'c:2', 3, '');
        INSERT INTO signal_circumstances VALUES ('LONELY', 'lonely', 'CUSTOM', 1);
        INSERT INTO signal_circumstance_headings VALUES ('c:2', 1), ('c:1', 2);
        INSERT INTO signal_circumstance_omissions VALUES ('LONELY', 18003017, 18003018);`);
    } finally {
      db.close();
    }
    const orderedDb = new NodeContentDbAdapter();
    try {
      await orderedDb.attachPack('study_signals', orderedPath);
      const ordered = new SignalsRepository({ contentDb: orderedDb });
      const promises = await ordered.getCircumstancePromises('LONELY');
      expect(promises.map((p) => p.headingTitle)).toEqual(['First for the reader', 'First in the book']);
      expect((await ordered.getCircumstances())[0]?.promiseCount).toBe(2);
      expect(await ordered.getChapterSignals(18, 3)).toHaveLength(1); // the mark in the chapter stays
    } finally {
      orderedDb.close();
    }
  });

  it('lists a category across a book, collections, and the daily promise with its 29 Feb fallback', async () => {
    expect((await repo.getBookSignals(5, 'WARNING')).map((s) => s.passageReference)).toEqual(['Deuteronomy 28:15-68']);
    expect(await repo.getCollections()).toEqual([{ collectionId: 'beatitudes', title: 'The Beatitudes', sourceId: 'clarke', itemCount: 1 }]);
    expect((await repo.getCollectionItems('beatitudes'))[0]?.passageReference).toBe('Matthew 5:3');
    const leap = await repo.getDailyPromise(2, 29);
    expect(leap?.title).toBe('A FEBRUARY PROMISE');
    expect(leap?.source.title).toBe("Faith's Checkbook");
    expect(await repo.getDailyPromise(3, 1)).toBeNull();
  });

  it('asks for the pack when it is not attached', async () => {
    const bare = new SignalsRepository({ contentDb: new NodeContentDbAdapter() });
    expect(await bare.isAvailable()).toBe(false);
    await expect(bare.getChapterSignals(20, 3)).rejects.toSatisfy(
      (error: unknown) => isAppError(error) && error.code === 'DB_CONTENT_PACK_NOT_ATTACHED',
    );
  });
});

describe('computeVerseMarks (D1 §4.7)', () => {
  const deut28 = Array.from({ length: 68 }, (_, i) => 5_028_001 + i);
  const signal = (id: number, category: VerseSignal['category'], start: number, end: number): VerseSignal => ({
    signalId: id,
    category,
    startVerseId: start,
    endVerseId: end,
    passageReference: '',
    sourceId: 's',
    headingId: null,
    headingTitle: null,
    entrySeq: id,
  });
  const signals = [signal(1, 'WARNING', 5_028_015, 5_028_068), signal(2, 'PROMISE', 5_028_008, 5_028_008), signal(3, 'COMMAND', 5_028_001, 5_028_002)];

  it('quiet style marks only the first verse of a long range', () => {
    const marks = computeVerseMarks(signals, deut28, 'quiet');
    expect([...marks.keys()].sort()).toEqual([5_028_001, 5_028_002, 5_028_008, 5_028_015]);
    expect(marks.get(5_028_015)?.categories).toEqual(['WARNING']);
  });

  it('labelled style marks every verse, and focus limits to one category', () => {
    expect(computeVerseMarks(signals, deut28, 'labelled').size).toBe(2 + 1 + 54);
    expect([...computeVerseMarks(signals, deut28, 'labelled', 'PROMISE').keys()]).toEqual([5_028_008]);
    expect(computeVerseMarks(signals, deut28, 'off').size).toBe(0);
  });

  it('orders several categories on one verse and counts verses for the pills', () => {
    const both = [signal(1, 'WARNING', 5_028_015, 5_028_015), signal(2, 'PROMISE', 5_028_015, 5_028_015)];
    expect(computeVerseMarks(both, deut28, 'quiet').get(5_028_015)?.categories).toEqual(['PROMISE', 'WARNING']);
    expect(countSignalVerses(signals, deut28)).toEqual({ PROMISE: 1, COMMAND: 2, WARNING: 54, WISDOM: 0 });
  });
});

describe('SignalsRepository with a pack built before 0.5.0', () => {
  it('reads its your-part / his-promise splits as the reader\'s part and God\'s, with no context or reading', async () => {
    const legacyPath = join(tmpRoot, 'study_signals_legacy.sqlite');
    const start = STUDY_SIGNALS_PACK_DDL.indexOf('CREATE TABLE signal_parts');
    const end = STUDY_SIGNALS_PACK_DDL.indexOf('CREATE TABLE signal_collections');
    const legacyDdl =
      STUDY_SIGNALS_PACK_DDL.slice(0, start) +
      `CREATE TABLE signal_conditions (
    signal_id INTEGER NOT NULL REFERENCES verse_signals(signal_id) ON DELETE CASCADE,
    translation_code TEXT NOT NULL,
    condition_verse_id INTEGER NOT NULL,
    condition_end_char INTEGER NOT NULL,
    rule TEXT NOT NULL,
    PRIMARY KEY (signal_id, translation_code)
);
` +
      STUDY_SIGNALS_PACK_DDL.slice(end);
    const db = new DatabaseSync(legacyPath);
    try {
      db.exec(legacyDdl);
      db.prepare("INSERT INTO signal_sources (source_id, title, compiler, edition, license, attribution_text) VALUES ('clarke', 'T', 'C', 'E', 'PD', 'Credit.')").run();
      db.prepare(
        `INSERT INTO verse_signals (category, start_verse_id, end_verse_id, source_id, heading_id, entry_seq, source_locator)
         VALUES ('PROMISE', 20003006, 20003006, 'clarke', NULL, 1, 'Proverbs 3:6')`,
      ).run();
      db.prepare("INSERT INTO signal_conditions VALUES (1, 'KJV', 20003006, 32, 'IMPERATIVE_AND_PROMISE')").run();
    } finally {
      db.close();
    }
    const legacyDb = new NodeContentDbAdapter();
    try {
      await legacyDb.attachPack('study_signals', legacyPath);
      const [card] = await new SignalsRepository({ contentDb: legacyDb }).getSignalCards(20_003_006, 'KJV');
      expect(card?.parts.map((p) => [p.party, p.role, p.startChar, p.endChar])).toEqual([
        ['HUMAN', 'DO', 0, 32],
        ['GOD', 'WILL_DO', 32, null],
      ]);
      expect([card?.context, card?.reading]).toEqual([null, null]);
    } finally {
      legacyDb.close();
    }
  });
});

describe('createPassagesStore (FR-502)', () => {
  const reader = {
    getVerseRange: async (_pack: string, code: string, start: number) => [{ plainText: `¶ ${code} ${start}` }],
  } as unknown as ReaderRepository;
  const text = { packId: 'trans_kjv', translationCode: 'KJV' };

  it('lists a book category once per passage, with a count that matches', async () => {
    const store = createPassagesStore(repo, reader);
    await store.getState().loadOverview(19);
    await store.getState().openList({ kind: 'book', bookNumber: 19, category: 'PROMISE' }, text);
    const { bookCounts, open } = store.getState();
    expect(open?.title).toBe('Promises in Psalms');
    expect(open?.entries).toHaveLength(1); // Psalm 37:23 is marked by Clarke and by Nave
    expect(bookCounts).toEqual({ PROMISE: 1, COMMAND: 0, WARNING: 0, WISDOM: 0 });
    expect(open?.entries[0]).toMatchObject({ passageReference: 'Psalms 37:23', heading: 'Direction', text: 'KJV 19037023' });
    expect(open?.credits).toEqual(["From Samuel Clarke's Collection (1803)."]);
  });

  it('opens a named collection and filters it by reference, heading or words', async () => {
    const store = createPassagesStore(repo, reader);
    await store.getState().loadOverview();
    expect(store.getState()).toMatchObject({ available: true, bookCounts: null });
    expect(store.getState().collections.map((c) => c.title)).toEqual(['The Beatitudes']);
    await store.getState().openList({ kind: 'collection', collectionId: 'beatitudes' }, text);
    const entries = store.getState().open?.entries ?? [];
    expect(entries.map((e) => e.startVerseId)).toEqual([40_005_003]);
    expect(filterPassages(entries, 'matthew KJV')).toHaveLength(1);
    expect(filterPassages(entries, 'matthew nowhere')).toHaveLength(0);
    expect(filterPassages(entries, ' ')).toBe(entries);
    await store.getState().openList({ kind: 'collection', collectionId: 'gone' }, text);
    expect(store.getState().open).toBeNull();
  });

  it('treats a missing pack as unavailable, not an error', async () => {
    const store = createPassagesStore(new SignalsRepository({ contentDb: new NodeContentDbAdapter() }));
    await store.getState().loadOverview(45);
    expect(store.getState()).toMatchObject({ available: false, status: 'ready', error: null });
  });
});

describe('createSignalsStore', () => {
  it('loads chapter signals and opens the cards for a tapped verse', async () => {
    const store = createSignalsStore(repo);
    await store.getState().loadChapter(20, 3);
    expect(store.getState().available).toBe(true);
    expect(store.getState().signals).toHaveLength(2);
    await store.getState().openCards(20_003_006, 'KJV');
    expect(store.getState().cards?.[0]?.headingTitle).toBe('Direction');
    store.getState().closeCards();
    expect(store.getState().cards).toBeNull();
  });

  it('opens a circumstance with the words of each promise in the reader translation', async () => {
    const reader = {
      getVerseRange: async (_pack: string, code: string, start: number, end: number) =>
        start === 19_037_023 ? [] : [{ plainText: `¶ ${code} ${start}` }, ...(end > start ? [{ plainText: `${code} ${end}` }] : [])],
    } as unknown as ReaderRepository;
    const store = createSignalsStore(repo, reader);
    await store.getState().loadCircumstances();
    expect(store.getState().circumstances.map((c) => c.code)).toEqual(['GUIDANCE', 'AFRAID']);
    await store.getState().showCircumstance('GUIDANCE', { packId: 'trans_kjv', translationCode: 'KJV' });
    const open = store.getState().openCircumstance;
    expect(open?.circumstance.label).toBe('unsure of the way');
    expect(open?.credits).toEqual(["From Samuel Clarke's Collection (1803)."]); // the Nave copy of Ps 37:23 is a duplicate
    expect(open?.promises.map((p) => p.text)).toEqual(['KJV 20003006', 'KJV 20003007 KJV 20003008', null]);
    store.getState().closeCircumstance();
    expect(store.getState().openCircumstance).toBeNull();
  });

  it("loads the day's promise with its words, and shapes its prayer", async () => {
    const reader = {
      getVerseRange: async (_pack: string, code: string, start: number) => [{ plainText: `¶ ${code} ${start}` }],
    } as unknown as ReaderRepository;
    const store = createSignalsStore(repo, reader);
    expect(store.getState().dailyPromiseStatus).toBe('idle');
    await store.getState().loadDailyPromise(new Date(2027, 1, 28), { packId: 'trans_kjv', translationCode: 'KJV' });
    const daily = store.getState().dailyPromise;
    expect(daily).toMatchObject({ title: 'A FEBRUARY PROMISE', text: 'KJV 19023001', translationCode: 'KJV' });
    expect(await store.getState().prayerSignalForDaily(daily!)).toEqual({ category: 'PROMISE', verse: 'KJV 19023001' });
    const written = { ...daily!, startVerseId: 19_023_002, endVerseId: 19_023_002 }; // no card, but a line of its own
    expect(await store.getState().prayerSignalForDaily(written)).toEqual({ category: 'PROMISE', opening: 'Lord, lead me.', verse: 'KJV 19023001' });
    const marked = { ...daily!, startVerseId: 20_003_006, endVerseId: 20_003_006 };
    expect(await store.getState().prayerSignalForDaily(marked)).toMatchObject({ opening: 'Lord, direct my paths.', closing: 'Keep me close to You.', reading: expect.stringContaining('God promises to direct my paths') });

    await store.getState().loadDailyPromise(new Date(2027, 2, 1));
    expect(store.getState()).toMatchObject({ dailyPromise: null, dailyPromiseStatus: 'ready', error: null });
    expect(await repo.getPromiseRanges()).toContainEqual({ startVerseId: 19_023_001, endVerseId: 19_023_001 });
    expect(await repo.getPromiseRanges()).not.toContainEqual({ startVerseId: 5_028_015, endVerseId: 5_028_068 });
  });

  it('treats a missing pack as "no signs", not an error', async () => {
    const store = createSignalsStore(new SignalsRepository({ contentDb: new NodeContentDbAdapter() }));
    await store.getState().loadChapter(20, 3);
    expect(store.getState()).toMatchObject({ available: false, signals: [], error: null });
    await store.getState().loadCircumstances();
    expect(store.getState()).toMatchObject({ circumstances: [], circumstancesStatus: 'ready', error: null });
  });
});
