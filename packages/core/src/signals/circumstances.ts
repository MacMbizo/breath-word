// A2 §4.5 FR-503 — "Promises for when I'm…": pure helpers the mobile and desktop screens share.
//
// Keeping a promise must take at most two taps (Keep → Keep in <pool>), so the pool is chosen for
// the user: a pool of the circumstance's FR-202 category, or a new private pool named for it.

import type { PrayerCategory, PrayerPoolView, SignalCircumstance } from '../domain/types';

export const PRAYER_CATEGORY_LABELS: Readonly<Record<PrayerCategory, string>> = {
  ANXIETY: 'Anxiety',
  GUIDANCE: 'Guidance',
  THANKSGIVING: 'Thanksgiving',
  FAMILY: 'Family',
  FINANCE: 'Finance',
  HEALING: 'Healing',
  CUSTOM: 'Custom',
};

/** "Promises for when I'm afraid". */
export function circumstanceHeading(circumstance: Pick<SignalCircumstance, 'label'>): string {
  return `Promises for when I’m ${circumstance.label}`;
}

/**
 * The title of the pool a promise from this circumstance is kept in when the user has none yet:
 * the category name ("Anxiety"), or for Custom the circumstance itself ("Grieving").
 */
export function circumstancePoolTitle(circumstance: Pick<SignalCircumstance, 'label' | 'poolCategory'>): string {
  if (circumstance.poolCategory !== 'CUSTOM') return PRAYER_CATEGORY_LABELS[circumstance.poolCategory];
  const label = circumstance.label.trim();
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/**
 * The pool to preselect: one the user can add to, of the circumstance's category (for Custom, the
 * one named for the circumstance), private pools first. `null` means "create one".
 */
export function poolForCircumstance(
  pools: readonly PrayerPoolView[],
  circumstance: Pick<SignalCircumstance, 'label' | 'poolCategory'>,
): PrayerPoolView | null {
  const title = circumstancePoolTitle(circumstance).toLocaleLowerCase();
  const writable = pools.filter((pool) => pool.userRole !== 'MEMBER' || pool.allowMemberContributions);
  const matches = writable.filter(
    (pool) =>
      pool.category === circumstance.poolCategory &&
      (circumstance.poolCategory !== 'CUSTOM' || pool.title.trim().toLocaleLowerCase() === title),
  );
  return matches.find((pool) => pool.visibility === 'PRIVATE') ?? matches[0] ?? null;
}

