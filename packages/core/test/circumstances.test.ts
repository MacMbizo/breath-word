// FR-503 — choosing the pool a promise is kept in ("Promises for when I'm…").

import { describe, expect, it } from 'vitest';

import type { PrayerPoolView } from '../src/domain/types';
import { circumstanceHeading, circumstancePoolTitle, poolForCircumstance } from '../src/signals/circumstances';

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
