// FR-505 — "Promises you kept": which captured passages count, their order, and the session made from them.

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { AppError } from '../src/errors/AppError';
import { PrayerPoolRepository } from '../src/repositories/prayer-pool-repository';
import { keptItemFor, keptPromiseTag, selectKeptPromises } from '../src/signals/kept-promises';
import { createPrayerStore } from '../src/stores/prayer-store';

import { NodeUserDbAdapter } from './helpers/node-user-db';
import { webCryptoAdapter } from './helpers/webcrypto-adapter';

const ME = '11111111-1111-4111-8111-111111111111';
const FRIEND = '22222222-2222-4222-8222-222222222222';

const ISA_41_10 = 23_041_010;
const PSA_56_3 = 19_056_003;
const PSA_88_18 = 19_088_018;

/** What the signals pack lists as promises: not Psalm 88:18. */
const RANGES = [
  { startVerseId: ISA_41_10, endVerseId: ISA_41_10 },
  { startVerseId: 19_056_001, endVerseId: 19_056_004 },
];

let userDb: NodeUserDbAdapter;
let repo: PrayerPoolRepository;
let tick = 0;

beforeEach(() => {
  tick = 0;
  userDb = new NodeUserDbAdapter();
  repo = new PrayerPoolRepository({ userDb, crypto: webCryptoAdapter, now: () => Date.parse('2026-11-25T08:30:00Z') + tick++ * 1000 });
});

afterEach(() => userDb.close());

const capture = async (poolId: string, verse: number, by = ME) =>
  repo.addItem({ poolId, createdByUserId: by, startVerseId: verse, endVerseId: verse, translationCode: 'KJV', capturedText: `verse ${verse}` });

describe('PrayerPoolRepository.listOwnItems', () => {
  it('gathers my items across pools, least recently prayed first', async () => {
    const anxiety = await repo.createPool({ ownerUserId: ME, title: 'Anxiety', category: 'ANXIETY' });
    const guidance = await repo.createPool({ ownerUserId: ME, title: 'Guidance', category: 'GUIDANCE' });
    const a = await capture(anxiety.id, ISA_41_10);
    const b = await capture(guidance.id, PSA_56_3);
    const c = await capture(anxiety.id, PSA_88_18);
    await repo.recordPray(ME, a.itemId, anxiety.id);
    await repo.recordPray(ME, c.itemId, anxiety.id);
    expect((await repo.listOwnItems(ME)).map((item) => item.itemId)).toEqual([b.itemId, a.itemId, c.itemId]);
  });

  it("leaves out other members' items, archived cards, deleted pools and pools I have left", async () => {
    const shared = await repo.createPool({ ownerUserId: FRIEND, title: 'Group', category: 'FAMILY', visibility: 'SHARED' });
    await repo.addMember(shared.id, ME);
    await capture(shared.id, PSA_56_3, FRIEND);
    const mine = await capture(shared.id, ISA_41_10);
    expect((await repo.listOwnItems(ME)).map((item) => item.itemId)).toEqual([mine.itemId]);

    await repo.removeMember(shared.id, ME);
    expect(await repo.listOwnItems(ME)).toEqual([]);

    const own = await repo.createPool({ ownerUserId: ME, title: 'Own', category: 'CUSTOM' });
    const archived = await capture(own.id, ISA_41_10);
    await repo.setArchived(ME, archived.itemId, own.id, true);
    expect(await repo.listOwnItems(ME)).toEqual([]);
    await capture(own.id, PSA_56_3);
    await repo.softDeletePool(own.id);
    expect(await repo.listOwnItems(ME)).toEqual([]);
  });
});

it('shows a captured verse without the KJV paragraph mark', async () => {
  const pool = await repo.createPool({ ownerUserId: ME, title: 'Anxiety', category: 'ANXIETY' });
  await repo.addItem({ poolId: pool.id, createdByUserId: ME, startVerseId: ISA_41_10, endVerseId: ISA_41_10, translationCode: 'KJV', capturedText: '¶ Fear thou not' });
  expect((await repo.listOwnItems(ME))[0]?.capturedText).toBe('Fear thou not');
});

describe('kept promise helpers', () => {
  it('calls a passage a promise only when a source lists one in it', () => {
    const items = [ISA_41_10, PSA_88_18, PSA_56_3].map((v) => ({ startVerseId: v, endVerseId: v }));
    expect(selectKeptPromises(items, RANGES).map((i) => i.startVerseId)).toEqual([ISA_41_10, PSA_56_3]);
    expect(keptItemFor(items, { startVerseId: PSA_56_3, endVerseId: PSA_56_3 })).toBe(items[2]);
    expect(keptItemFor(items, { startVerseId: PSA_56_3, endVerseId: PSA_56_3 + 1 })).toBeNull();
  });

  it('tags a kept promise gently', () => {
    const now = new Date(2026, 11, 2, 7, 0);
    const kept = (day: number, extra = {}) => ({ createdAt: new Date(2026, 11, day, 23, 0).toISOString(), prayCount: 0, ...extra });
    expect(keptPromiseTag(kept(2), now)).toBe('Kept today');
    expect(keptPromiseTag(kept(1), now)).toBe('Kept yesterday');
    expect(keptPromiseTag(kept(-20), now)).toBe('Kept');
    expect(keptPromiseTag(kept(1, { prayCount: 3 }), now)).toBe('Prayed 3×');
    expect(keptPromiseTag(kept(1, { prayCount: 3, answeredAt: '2026-12-01T00:00:00Z' }), now)).toBe('Answered');
  });
});

describe('prayer store: praying through my promises', () => {
  it('queues the kept promises in rotation order, or from the one chosen, and a prayed one goes to the back', async () => {
    const store = createPrayerStore(repo, null, async () => RANGES);
    const pool = await repo.createPool({ ownerUserId: ME, title: 'Anxiety', category: 'ANXIETY' });
    const isaiah = await capture(pool.id, ISA_41_10);
    await capture(pool.id, PSA_88_18);
    const psalm = await capture(pool.id, PSA_56_3);

    expect((await store.getState().loadPromiseQueue(ME)).map((i) => i.itemId)).toEqual([isaiah.itemId, psalm.itemId]);
    expect((await store.getState().loadPromiseQueue(ME, psalm.itemId)).map((i) => i.itemId)).toEqual([psalm.itemId, isaiah.itemId]);

    await store.getState().recordPray(ME, isaiah.itemId, pool.id);
    expect((await store.getState().loadPromiseQueue(ME)).map((i) => i.itemId)).toEqual([psalm.itemId, isaiah.itemId]);
    expect(store.getState().rotationStatus).toBe('ready');
  });

  it('is simply empty without the signals pack', async () => {
    const store = createPrayerStore(repo, null, async () => {
      throw new AppError({ code: 'DB_CONTENT_PACK_NOT_ATTACHED', domain: 'DB', retryPolicy: 'USER_ACTION', userMessage: 'Get the pack.' });
    });
    expect(await store.getState().loadKeptPromises(ME)).toEqual([]);
    expect(store.getState().keptPromisesStatus).toBe('ready');
  });
});
