// FR-503 — choosing the pool a promise is kept in ("Promises for when I'm…").

import { describe, expect, it } from 'vitest';

import type { PrayerPoolView, SignalCircumstance } from '../src/domain/types';
import {
  circumstanceHeading,
  circumstancePoolTitle,
  filterCircumstances,
  findOrCreatePool,
  groupCircumstancesIntoClusters,
  keepCircumstancePromise,
  poolForCircumstance,
} from '../src/signals/circumstances';

function pool(id: string, title: string, category: PrayerPoolView['category'], extra: Partial<PrayerPoolView> = {}): PrayerPoolView {
  return {
    id,
    ownerUserId: 'u1',
    title,
    category,
    colorHex: '#000000',
    visibility: 'PRIVATE',
    allowMemberContributions: false,
    createdAt: '2026-11-30T00:00:00Z',
    updatedAt: '2026-11-30T00:00:00Z',
    userRole: 'OWNER',
    activeItemsCount: 0,
    answeredItemsCount: 0,
    memberCount: 1,
    ...extra,
  };
}

const afraid = { label: 'afraid', poolCategory: 'ANXIETY' as const };
const grieving = { label: 'grieving', poolCategory: 'CUSTOM' as const };

describe('FR-503 circumstance helpers', () => {
  it('names the screen and the pool a new promise would start', () => {
    expect(circumstanceHeading(afraid)).toBe('Promises for when I’m afraid');
    expect(circumstancePoolTitle(afraid)).toBe('Anxiety');
    expect(circumstancePoolTitle(grieving)).toBe('Grieving');
  });

  it('prefers a private pool of the category the user can add to', () => {
    const pools = [
      pool('shared', 'Small group worries', 'ANXIETY', { visibility: 'SHARED', userRole: 'MEMBER', allowMemberContributions: true }),
      pool('readonly', 'Church list', 'ANXIETY', { visibility: 'SHARED', userRole: 'MEMBER' }),
      pool('mine', 'My worries', 'ANXIETY'),
    ];
    expect(poolForCircumstance(pools, afraid)?.id).toBe('mine');
    expect(poolForCircumstance(pools.slice(0, 2), afraid)?.id).toBe('shared');
    expect(poolForCircumstance([pools[1]!], afraid)).toBeNull();
  });

  it('matches a Custom circumstance only to the pool named for it', () => {
    const pools = [pool('missions', 'Missions', 'CUSTOM'), pool('grief', 'grieving ', 'CUSTOM')];
    expect(poolForCircumstance(pools, grieving)?.id).toBe('grief');
    expect(poolForCircumstance(pools.slice(0, 1), grieving)).toBeNull();
  });
});

describe('keepCircumstancePromise', () => {
  const promise = { startVerseId: 23_041_010, endVerseId: 23_041_010 };
  const fakeStore = () => {
    const calls: string[] = [];
    return {
      calls,
      store: {
        createPool: async (p: { title: string; category: PrayerPoolView['category'] }) => {
          calls.push(`create ${p.title} ${p.category}`);
          return pool('new', p.title, p.category);
        },
        capture: async (_user: string, p: { poolId: string; capturedText: string }) => {
          calls.push(`capture ${p.poolId} ${p.capturedText}`);
          return {};
        },
      },
    };
  };

  it('captures into the chosen pool', async () => {
    const { calls, store } = fakeStore();
    const kept = await keepCircumstancePromise(store, { userId: 'u1', circumstance: afraid, pool: pool('mine', 'My worries', 'ANXIETY'), promise, translationCode: 'KJV', text: 'Fear thou not' });
    expect(kept?.id).toBe('mine');
    expect(calls).toEqual(['capture mine Fear thou not']);
  });

  it('finds or creates the pool a user names themselves', async () => {
    const { calls, store } = fakeStore();
    const mine = pool('mine', "My sister's healing", 'CUSTOM');
    const church = pool('church', 'Youth group', 'CUSTOM', { visibility: 'SHARED', userRole: 'MEMBER' });
    expect((await findOrCreatePool(store, 'u1', [mine], "  my  sister's healing "))?.id).toBe('mine');
    expect(await findOrCreatePool(store, 'u1', [mine], '   ')).toBeNull();
    expect(calls).toEqual([]);
    await findOrCreatePool(store, 'u1', [mine, church], 'Youth group'); // never silently shared
    await findOrCreatePool(store, 'u1', [mine], 'healing');
    expect(calls).toEqual(['create Youth group CUSTOM', 'create healing HEALING']);
  });

  it('starts the circumstance pool when the user has none', async () => {
    const { calls, store } = fakeStore();
    const kept = await keepCircumstancePromise(store, { userId: 'u1', circumstance: grieving, pool: null, promise, translationCode: 'KJV', text: 'Blessed are they that mourn' });
    expect(kept?.title).toBe('Grieving');
    expect(calls).toEqual(['create Grieving CUSTOM', 'capture new Blessed are they that mourn']);
  });
});

describe('circumstance clustering & search filtering', () => {
  const circ = (code: string, label: string): SignalCircumstance => ({
    code,
    label,
    poolCategory: 'CUSTOM',
    sortOrder: 0,
    promiseCount: 5,
  });

  const sample: SignalCircumstance[] = [
    circ('THANKFUL', 'thankful and full of joy'),
    circ('AFRAID', 'afraid'),
    circ('WEARY', 'weak or weary'),
    circ('GUILTY', 'carrying guilt'),
    circ('FUTURE_ONE', 'homesick'),
  ];

  it('filters case-insensitively by label or code', () => {
    expect(filterCircumstances(sample, '  WEARY ').map((c) => c.code)).toEqual(['WEARY']);
    expect(filterCircumstances(sample, 'afraid').map((c) => c.code)).toEqual(['AFRAID']);
    expect(filterCircumstances(sample, '').length).toBe(sample.length);
  });

  it('groups into pastoral clusters in canonical order and places unknown codes in seasons', () => {
    const clusters = groupCircumstancesIntoClusters(sample);
    expect(clusters.map((c) => c.id)).toEqual(['heavy', 'hard', 'battle', 'seasons']);
    expect(clusters.find((c) => c.id === 'seasons')?.items.map((i) => i.code)).toEqual([
      'THANKFUL',
      'FUTURE_ONE',
    ]);
  });

  it('omits empty clusters when a search query narrows results', () => {
    const clusters = groupCircumstancesIntoClusters(sample, 'guilt');
    expect(clusters.map((c) => c.id)).toEqual(['battle']);
    expect(clusters[0]?.items.map((i) => i.code)).toEqual(['GUILTY']);
  });
});
