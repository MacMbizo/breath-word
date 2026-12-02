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

/** The longest name the apps let a user give a pool. */
export const POOL_TITLE_MAX = 60;

/**
 * FR-201 / FR-202 — the pool a user means by a name they typed: their private pool of that name, or a
 * new one. The app's categories are only suggestions, so any name will do; a name that matches one
 * ("Healing") takes that category. `null` = a blank name, or the store reported a failure.
 */
export async function findOrCreatePool(
  store: Pick<KeepPromiseStore, 'createPool'>,
  ownerUserId: string,
  pools: readonly PrayerPoolView[],
  name: string,
): Promise<PrayerPoolView | null> {
  const title = name.trim().replace(/\s+/g, ' ');
  if (title === '') return null;
  const wanted = title.toLocaleLowerCase();
  const existing = pools.find((pool) => pool.visibility === 'PRIVATE' && pool.title.trim().toLocaleLowerCase() === wanted);
  if (existing !== undefined) return existing;
  const categories = Object.keys(PRAYER_CATEGORY_LABELS) as PrayerCategory[];
  const category = categories.find((c) => PRAYER_CATEGORY_LABELS[c].toLocaleLowerCase() === wanted) ?? 'CUSTOM';
  return store.createPool({ ownerUserId, title, category });
}

/** What Keep needs: a few of the prayer store's actions (so the helper stays easy to test). */
export interface KeepPromiseStore {
  createPool(params: { ownerUserId: string; title: string; category: PrayerCategory }): Promise<PrayerPoolView | null>;
  capture(
    userId: string,
    params: {
      poolId: string;
      createdByUserId: string;
      startVerseId: number;
      endVerseId: number;
      translationCode: string;
      capturedText: string;
    },
  ): Promise<unknown>;
}

export interface KeepPromiseParams {
  readonly userId: string;
  readonly circumstance: Pick<SignalCircumstance, 'label' | 'poolCategory'>;
  /** The pool the user chose, or `null` to start the circumstance's own private pool. */
  readonly pool: PrayerPoolView | null;
  readonly promise: { readonly startVerseId: number; readonly endVerseId: number };
  readonly translationCode: string;
  readonly text: string;
}

/**
 * FR-503 — keep a promise in a prayer pool (FR-201), creating the circumstance's pool first when
 * the user has none. Returns the pool it went into, or `null` if the store reported a failure.
 */
export async function keepCircumstancePromise(store: KeepPromiseStore, params: KeepPromiseParams): Promise<PrayerPoolView | null> {
  const pool =
    params.pool ??
    (await store.createPool({
      ownerUserId: params.userId,
      title: circumstancePoolTitle(params.circumstance),
      category: params.circumstance.poolCategory,
    }));
  if (pool === null) return null;
  const item = await store.capture(params.userId, {
    poolId: pool.id,
    createdByUserId: params.userId,
    startVerseId: params.promise.startVerseId,
    endVerseId: params.promise.endVerseId,
    translationCode: params.translationCode,
    capturedText: params.text,
  });
  return item === null ? null : pool;
}
