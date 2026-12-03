// FR-107 / FR-304 / FR-505 — what the OS should be asked to show, and when.
//
// Pure planning: the platform adapter replaces everything it has scheduled with this list, so the
// plan is always the whole truth. Days are dated one by one rather than repeated, because each
// day carries its own promise. The plan is renewed every time the app is opened; someone who
// stays away longer than the horizon simply stops hearing from us (never a nag, FR-107).

import type { ApplicationCheckupReminder } from './types';

/** Days of daily reminders scheduled ahead. With the checkup cap this stays under iOS's limit of 64. */
export const REMINDER_HORIZON_DAYS = 30;

/** Most checkup reminders scheduled at once (the earliest ones win). */
export const MAX_SCHEDULED_CHECKUPS = 30;

/** Where tapping a notification leads. */
export type ReminderTarget = { readonly kind: 'daily' } | { readonly kind: 'checkup'; readonly verseId: number };

/** One notification for the OS to show at `at`. Holds no private note text: it may show on a lock screen. */
export interface PlannedNotification {
  readonly id: string;
  readonly title: string;
  readonly body: string;
  /** Epoch milliseconds. */
  readonly at: number;
  readonly target: ReminderTarget;
}

/** The words a daily reminder carries when it includes the day's promise (FR-505). */
export interface ReminderPromise {
  readonly passageReference: string;
  readonly words: string;
}

export interface ReminderPlanInput {
  readonly schedule: { readonly enabled: boolean; readonly hour: number; readonly minute: number };
  readonly checkups: readonly ApplicationCheckupReminder[];
  readonly now: number;
  /** The promise for a local calendar day, or `null` for a plain reminder. */
  readonly promiseFor?: (day: Date) => Promise<ReminderPromise | null>;
}

/** The next `REMINDER_HORIZON_DAYS` daily moments at the chosen wall-clock time, after `now`. */
export function upcomingDailyTimes(hour: number, minute: number, now: number): Date[] {
  const start = new Date(now);
  // Built from calendar parts, so the wall-clock time holds across a daylight-saving change.
  const at = (offset: number) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + offset, hour, minute);
  const first = at(0).getTime() > now ? 0 : 1;
  return Array.from({ length: REMINDER_HORIZON_DAYS }, (_, i) => at(first + i));
}

/** Everything the OS should have scheduled, earliest first. */
export async function planReminders(input: ReminderPlanInput): Promise<PlannedNotification[]> {
  const { schedule, checkups, now, promiseFor } = input;
  const planned: PlannedNotification[] = [];

  if (schedule.enabled) {
    for (const day of upcomingDailyTimes(schedule.hour, schedule.minute, now)) {
      const promise = promiseFor === undefined ? null : await promiseFor(day);
      planned.push({
        id: `daily-${day.getFullYear()}-${day.getMonth() + 1}-${day.getDate()}`,
        title: promise === null ? 'A quiet moment' : `Today’s promise · ${promise.passageReference}`,
        body: promise === null ? 'Time with God’s Word, whenever you are ready.' : promise.words,
        at: day.getTime(),
        target: { kind: 'daily' },
      });
    }
  }

  const upcoming = checkups
    .filter((c) => !c.dismissed && Date.parse(c.remindAt) > now)
    .sort((a, b) => Date.parse(a.remindAt) - Date.parse(b.remindAt))
    .slice(0, MAX_SCHEDULED_CHECKUPS);
  for (const checkup of upcoming) {
    planned.push({
      id: `checkup-${checkup.noteId}`,
      title: `Looking back · ${checkup.passageReference}`,
      body: 'How did you live out this passage?',
      at: Date.parse(checkup.remindAt),
      target: { kind: 'checkup', verseId: checkup.startVerseId },
    });
  }

  return planned.sort((a, b) => a.at - b.at);
}

/** Read a target back from the data an OS notification carried; `null` when it is not ours. */
export function parseReminderTarget(value: unknown): ReminderTarget | null {
  if (typeof value !== 'object' || value === null) return null;
  const { kind, verseId } = value as { kind?: unknown; verseId?: unknown };
  if (kind === 'daily') return { kind };
  return kind === 'checkup' && typeof verseId === 'number' ? { kind, verseId } : null;
}
