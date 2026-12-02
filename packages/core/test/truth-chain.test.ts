// FR-507 Truth Chain: the links query and the store that follows them.

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { STUDY_REFS_PACK_DDL, STUDY_SIGNALS_PACK_DDL } from '../src/content/pack-schema';
import type { ReaderRepository } from '../src/repositories/reader-repository';
import { SignalsRepository } from '../src/repositories/signals-repository';
import { StudyRefsRepository } from '../src/repositories/study-refs-repository';
import { createSignalsStore, type DailyPromiseView } from '../src/stores/signals-store';
import { createTruthChainStore } from '../src/stores/truth-chain-store';

import { NodeContentDbAdapter } from './helpers/node-content-db';
import { DatabaseSync } from './helpers/node-sqlite';

const root = mkdtempSync(join(tmpdir(), 'bw-chain-'));
const contentDb = new NodeContentDbAdapter();
const studyRefs = new StudyRefsRepository({ contentDb });
const signals = new SignalsRepository({ contentDb });
const text = { packId: 'trans_kjv', translationCode: 'KJV' };

const JOHN = 62_001_009;
const PSALM = 19_032_005;
const CONDITION = '¶ If we confess our sins,';
const WORDS: Record<number, string> = {
  [JOHN]: `${CONDITION} he is faithful and just to forgive us our sins.`,
  [PSALM]: 'I acknowledged my sin unto thee.',
};
const reader = {
  getVerseRange: (_pack: string, _code: string, start: number) =>
    Promise.resolve(WORDS[start] === undefined ? [] : [{ canonicalVerseId: start, plainText: WORDS[start] }]),
} as unknown as ReaderRepository;

const build = (name: string, ddl: string, sql: string): string => {
  const path = join(root, `${name}.sqlite`);
  const db = new DatabaseSync(path);
  try {
    db.exec(ddl);
    db.exec(sql);
  } finally {
    db.close();
  }
  return path;
};

beforeAll(async () => {
  const refs = build(
    'study_refs',
    STUDY_REFS_PACK_DDL,
    `INSERT INTO cross_references (from_verse_id, to_start_verse_id, to_end_verse_id, votes, source) VALUES
       (${JOHN}, 20028013, 20028013, 170, 'OPENBIBLE'),
       (${JOHN}, ${PSALM}, ${PSALM}, 187, 'OPENBIBLE'),
       (${JOHN}, 1001001, 1001001, -3, 'OPENBIBLE'),
       (${JOHN}, 62001008, 62001010, 50, 'OPENBIBLE'),
       (${JOHN - 1}, ${PSALM}, ${PSALM}, 9, 'OPENBIBLE'),
       (${PSALM}, ${JOHN}, ${JOHN}, 90, 'OPENBIBLE');`,
  );
  const signs = build(
    'study_signals',
    STUDY_SIGNALS_PACK_DDL,
    `INSERT INTO signal_sources (source_id, title, compiler, edition, license, attribution_text) VALUES ('clarke', 'Promises', 'Clarke', '1803', 'Public Domain', 'From Clarke.');
     INSERT INTO verse_signals (signal_id, category, start_verse_id, end_verse_id, source_id, entry_seq, source_locator) VALUES
       (1, 'PROMISE', ${JOHN}, ${JOHN}, 'clarke', 1, '1 John 1:9'),
       (2, 'PROMISE', 20028013, 20028013, 'clarke', 2, 'Proverbs 28:13'),
       (3, 'WARNING', 20028010, 20028014, 'clarke', 3, 'Proverbs 28:10-14');
     INSERT INTO signal_parts (signal_id, translation_code, verse_id, seq, end_char, party, role, rule) VALUES
       (1, 'KJV', ${JOHN}, 1, ${CONDITION.length}, 'HUMAN', 'SAY', 'IF_CLAUSE'),
       (1, 'KJV', ${JOHN}, 2, NULL, 'GOD', 'WILL_DO', 'IF_CLAUSE');`,
  );
  await contentDb.attachPack('study_refs', refs);
  await contentDb.attachPack('study_signals', signs);
});

afterAll(() => {
  contentDb.close();
  rmSync(root, { recursive: true, force: true });
});

describe('getLinkedPassages', () => {
  it('lists each passage once, strongest first, without rejected links or links into itself', async () => {
    const links = await studyRefs.getLinkedPassages(JOHN - 1, JOHN, 10);
    expect(links.map((l) => [l.startVerseId, l.votes])).toEqual([
      [PSALM, 187],
      [20_028_013, 170],
    ]);
    expect(links.every((l) => l.sourceName === 'OpenBible.info')).toBe(true);
  });
});

describe('praying a promise from a list', () => {
  it('splits a verse that opens with ¶ where the sentence divides', async () => {
    const store = createSignalsStore(signals, reader);
    const promise = (await signals.getSignalCards(JOHN, 'KJV'))[0]!;
    const signal = await store.getState().prayerSignalFor(promise, text);
    expect(signal.parts?.map((p) => p.text)).toEqual(['If we confess our sins,', 'he is faithful and just to forgive us our sins.']);
    const daily = { startVerseId: JOHN, endVerseId: JOHN, packId: 'trans_kjv', translationCode: 'KJV' } as DailyPromiseView;
    expect((await store.getState().prayerSignalForDaily(daily)).parts).toEqual(signal.parts);
    expect(await store.getState().prayerSignalFor(promise, undefined)).toEqual({ category: 'PROMISE' });
  });
});

describe('truth chain store', () => {
  it('shows the condition, the promise and the linked passages', async () => {
    const store = createTruthChainStore(studyRefs, signals, reader);
    await store.getState().open({ startVerseId: JOHN, endVerseId: JOHN }, text);
    const chain = store.getState().chain!;
    expect(chain.parts.map((p) => [p.party, p.text])).toEqual([
      ['HUMAN', 'If we confess our sins,'],
      ['GOD', 'he is faithful and just to forgive us our sins.'],
    ]);
    expect(chain.text).toBe('If we confess our sins, he is faithful and just to forgive us our sins.');
    expect(chain.credit).toBe('From Clarke.');
    expect(chain.prayerSignal?.parts?.[0]?.text).toBe('If we confess our sins,');
    expect(chain.links[0]).toMatchObject({ startVerseId: PSALM, text: 'I acknowledged my sin unto thee.', categories: [] });
    expect(chain.links[1]).toMatchObject({ text: null, categories: ['PROMISE', 'WARNING'] });
  });

  it('follows a link and comes back', async () => {
    const store = createTruthChainStore(studyRefs, signals, reader);
    await store.getState().open({ startVerseId: JOHN, endVerseId: JOHN }, text);
    await store.getState().follow(store.getState().chain!.links[0]!, text);
    expect(store.getState().trail.map((s) => s.startVerseId)).toEqual([JOHN, PSALM]);
    expect(store.getState().chain).toMatchObject({ startVerseId: PSALM, parts: [], credit: null, prayerSignal: undefined });
    await store.getState().back(text);
    expect(store.getState().chain?.startVerseId).toBe(JOHN);
    await store.getState().back(text);
    expect(store.getState().trail).toHaveLength(1);
    store.getState().close();
    expect(store.getState()).toMatchObject({ trail: [], chain: null });
  });

  it('refreshes for another translation or a newly installed pack, and only then', async () => {
    const late = new NodeContentDbAdapter();
    const store = createTruthChainStore(new StudyRefsRepository({ contentDb: late }), new SignalsRepository({ contentDb: late }), reader);
    await store.getState().open({ startVerseId: JOHN, endVerseId: JOHN }, text);
    expect(store.getState().chain?.linksAvailable).toBe(false);
    await late.attachPack('study_refs', join(root, 'study_refs.sqlite'));
    await store.getState().refresh(text);
    const chain = store.getState().chain;
    expect(chain?.links).toHaveLength(2);
    await store.getState().refresh(text);
    expect(store.getState().chain).toBe(chain);
    await store.getState().refresh({ packId: 'trans_web', translationCode: 'WEB' });
    expect(store.getState().chain).not.toBe(chain);
    late.close();
  });

  it('stays closed when closed while loading', async () => {
    const store = createTruthChainStore(studyRefs, signals, reader);
    const opening = store.getState().open({ startVerseId: JOHN, endVerseId: JOHN }, text);
    store.getState().close();
    await opening;
    expect(store.getState().chain).toBeNull();
  });

  it('without the packs it still shows the verse and says the links are missing', async () => {
    const empty = new NodeContentDbAdapter();
    const store = createTruthChainStore(new StudyRefsRepository({ contentDb: empty }), new SignalsRepository({ contentDb: empty }), reader);
    await store.getState().open({ startVerseId: JOHN, endVerseId: JOHN }, text);
    expect(store.getState().chain).toMatchObject({ linksAvailable: false, links: [], parts: [] });
    expect(store.getState().error).toBeNull();
    empty.close();
  });
});
