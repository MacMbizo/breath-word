// A2 §4.5 FR-505 — "Promises you kept": pure helpers the mobile and desktop screens share.
//
// A kept promise is a passage the user captured themselves (FR-201) that a source compilation
// lists as a promise. A captured lament or command stays in its pool but is never called a promise.

import type { PrayerPoolItemView, SignalCircumstance } from '../domain/types';

/** An inclusive `BBCCCVVV` range. */
export interface PromiseRange {
  readonly startVerseId: number;
  readonly endVerseId: number;
}

/** Where a daily promise is kept when the user has no pool for it yet: a private "Promises" pool. */
export const DAILY_PROMISE_POOL: Pick<SignalCircumstance, 'label' | 'poolCategory'> = { label: 'promises', poolCategory: 'CUSTOM' };

/** The kept items that touch a listed promise, in the order given (the FR-203 rotation order). */
export function selectKeptPromises<T extends PromiseRange>(items: readonly T[], promises: readonly PromiseRange[]): T[] {
  return items.filter((item) => promises.some((p) => p.startVerseId <= item.endVerseId && p.endVerseId >= item.startVerseId));
}

/** The kept item for exactly this passage, so today's promise can say it is already kept. */
export function keptItemFor<T extends PromiseRange>(items: readonly T[], passage: PromiseRange): T | null {
  return items.find((item) => item.startVerseId === passage.startVerseId && item.endVerseId === passage.endVerseId) ?? null;
}

/** "Answered", "Prayed 3×", or when it was kept. Never a count of days missed (FR-107 tone). */
export function keptPromiseTag(item: Pick<PrayerPoolItemView, 'answeredAt' | 'prayCount' | 'createdAt'>, now: Date = new Date()): string {
  if (item.answeredAt !== undefined) return 'Answered';
  if (item.prayCount > 0) return `Prayed ${item.prayCount}×`;
  const days = Math.round((startOfDay(now) - startOfDay(new Date(item.createdAt))) / 86_400_000);
  if (days <= 0) return 'Kept today';
  return days === 1 ? 'Kept yesterday' : 'Kept';
}

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}
