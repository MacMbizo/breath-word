// FR-508 Unfolding Story: the pack queries and the store over them.

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { STUDY_REFS_PACK_DDL } from '../src/content/pack-schema';
import { formatStoryYears, storyDateLine } from '../src/domain/story-years';
import type { ReaderRepository } from '../src/repositories/reader-repository';
import { StudyRefsRepository } from '../src/repositories/study-refs-repository';
import { createStoryStore, STORY_OPENING_VERSES } from '../src/stores/story-store';

import { NodeContentDbAdapter } from './helpers/node-content-db';
import { DatabaseSync } from './helpers/node-sqlite';

const root = mkdtempSync(join(tmpdir(), 'bw-story-'));
const contentDb = new NodeContentDbAdapter();
const repository = new StudyRefsRepository({ contentDb });
const text = { packId: 'trans_kjv', translationCode: 'KJV' };

/** Every verse from start to end of one chapter, as the reader would return them. */
const reader = {
  getVerseRange: (_pack: string, translationCode: string, start: number, end: number) =>
    Promise.resolve(
      Array.from({ length: Math.min(end - start + 1, 120) }, (_, i) => ({
        translationCode,
        canonicalVerseId: start + i,
        chapter: Math.floor(start / 1000) % 1000,
        verse: (start % 1000) + i,
        plainText: `¶ words ${start + i}`,
      })),
    ),
} as unknown as ReaderRepository;

beforeAll(async () => {
  const path = join(root, 'study_refs.sqlite');
  const db = new DatabaseSync(path);
  try {
    db.exec(STUDY_REFS_PACK_DDL);
    db.exec(`
      INSERT INTO factbook_entities (entity_id, entity_type, name, summary, latitude, longitude, metadata_json) VALUES ('place:adullam_31', 'place', 'Adullam', 's', 31.6, 34.9, '{}');
      INSERT INTO story_eras VALUES ('KINGS', 'Solomon and the kings', 'Kings', 2), ('DAVID', 'Saul and David', 'David', 1);
      INSERT INTO story_sequence (item_id, era_id, title, kind, start_verse_id, end_verse_id, start_year, end_year, date_basis, place_entity_id, placed_by, note, parallels_json) VALUES
        (1, 'DAVID', 'The cave of Adullam', 'STORY', 9022001, 9022002, -1095, -1055, 'Reign of Saul', 'place:adullam_31', NULL, NULL, '[]'),
        (2, 'DAVID', 'Written inside the cave', 'PSALM', 19142001, 19142007, -1095, -1055, 'Reign of Saul', 'place:adullam_31', 'A Prayer when he was in the cave.', 'n', '[[40003013,40003017]]'),
        (3, 'KINGS', 'Amos', 'WRITING', 30001001, 30009015, -788, -787, 'Prophecies of Amos', NULL, NULL, NULL, 'broken');`);
  } finally {
    db.close();
  }
  await contentDb.attachPack('study_refs', path);
});

afterAll(() => {
  contentDb.close();
  rmSync(root, { recursive: true, force: true });
});

describe('story years', () => {
  it.each([
    [-1491, -1491, 'approx. 1491 BC'],
    [-1095, -1055, 'approx. 1095–1055 BC'],
    [-4, 30, 'approx. 4 BC – AD 30'],
    [57, 60, 'approx. AD 57–60'],
    [49, 49, 'approx. AD 49'],
  ])('%i to %i', (start, end, label) => {
    expect(formatStoryYears(start, end)).toBe(label);
  });
});

it('names the source beside a date', () => {
  expect(storyDateLine('approx. AD 49', 'Jerusalem Council')).toBe('approx. AD 49 (Theographic: Jerusalem Council)');
});

describe('story queries', () => {
  it('lists eras in order with the span of their narrative only', async () => {
    expect(await repository.getStoryEras()).toEqual([
      { eraId: 'DAVID', title: 'Saul and David', shortTitle: 'David', years: 'approx. 1095–1055 BC' },
      { eraId: 'KINGS', title: 'Solomon and the kings', shortTitle: 'Kings', years: null },
    ]);
  });

  it('puts Psalm 142 straight after 1 Samuel 22:1-2, with its place, date and title', async () => {
    const [cave, psalm] = await repository.getStoryItems('DAVID');
    expect(cave).toMatchObject({ startVerseId: 9022001, endVerseId: 9022002, place: { name: 'Adullam' }, years: 'approx. 1095–1055 BC' });
    expect(psalm).toMatchObject({ kind: 'PSALM', startVerseId: 19142001, place: { name: 'Adullam' }, placedBy: 'A Prayer when he was in the cave.' });
    expect(psalm!.parallels.map((p) => p.startVerseId)).toEqual([40003013]);
    expect((await repository.getStoryItems('KINGS'))[0]!.parallels).toEqual([]);
  });

  it('finds the passage holding a chapter, also inside a longer one', async () => {
    expect(await repository.findStoryItem(9, 22)).toEqual({ eraId: 'DAVID', itemId: 1 });
    expect(await repository.findStoryItem(30, 5)).toEqual({ eraId: 'KINGS', itemId: 3 });
    expect(await repository.findStoryItem(66, 1)).toBeNull();
  });
});

describe('story store', () => {
  it('enters at the open chapter with its words, and opens a long book with its first verses', async () => {
    const store = createStoryStore(repository, reader);
    await store.getState().enter({ bookNumber: 19, chapter: 142 }, text);
    expect(store.getState()).toMatchObject({ status: 'ready', available: true, eraId: 'DAVID', focusItemId: 2 });
    expect(store.getState().passages.map((p) => p.verses?.length)).toEqual([2, 7]);
    expect(store.getState().passages[0]!.verses![0]!.text).toBe('words 9022001');

    await store.getState().openEra('KINGS', text);
    expect(store.getState()).toMatchObject({ eraId: 'KINGS', focusItemId: null });
    expect(store.getState().passages[0]).toMatchObject({ nextVerseId: 30001013 });
    expect(store.getState().passages[0]!.verses).toHaveLength(STORY_OPENING_VERSES);
  });

  it('starts at the first era when the open chapter is not in the story', async () => {
    const store = createStoryStore(repository, reader);
    await store.getState().enter({ bookNumber: 66, chapter: 1 }, text);
    expect(store.getState()).toMatchObject({ eraId: 'DAVID', focusItemId: null });
  });

  it('keeps the era chosen last when an earlier one is still loading', async () => {
    const store = createStoryStore(repository, reader);
    await Promise.all([store.getState().enter({ bookNumber: 9, chapter: 22 }, text), store.getState().openEra('KINGS', text)]);
    expect(store.getState().eraId).toBe('KINGS');
  });

  it('says it is unavailable for a pack built before the story, and for no pack', async () => {
    const oldPath = join(root, 'old.sqlite');
    const old = new DatabaseSync(oldPath);
    old.exec(STUDY_REFS_PACK_DDL);
    old.exec('DROP TABLE story_sequence; DROP TABLE story_eras;');
    old.close();
    const oldDb = new NodeContentDbAdapter();
    try {
      const store = createStoryStore(new StudyRefsRepository({ contentDb: oldDb }), reader);
      await store.getState().enter(undefined, text);
      expect(store.getState()).toMatchObject({ status: 'ready', available: false, error: null });
      await oldDb.attachPack('study_refs', oldPath);
      await store.getState().enter(undefined, text);
      expect(store.getState()).toMatchObject({ status: 'ready', available: false, error: null });
    } finally {
      oldDb.close();
    }
  });
});
