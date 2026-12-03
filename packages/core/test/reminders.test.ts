// FR-107 / FR-304 / FR-505 — what the OS is asked to show, and when the store asks.

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { NotificationPermission, NotificationsAdapter } from '../src/adapters';
import {
  MAX_SCHEDULED_CHECKUPS,
  parseReminderTarget,
  planReminders,
  REMINDER_HORIZON_DAYS,
  upcomingDailyTimes,
  type PlannedNotification,
} from '../src/domain/reminder-plan';
import type { ApplicationCheckupReminder } from '../src/domain/types';
import { HabitsRepository } from '../src/repositories/habits-repository';
import { createRemindersStore } from '../src/stores/reminders-store';

import { NodeLocalDeviceAdapter } from './helpers/node-local-device';

/** 3 December 2026, 09:00 on the test machine's own clock. */
const NOW = new Date(2026, 11, 3, 9, 0).getTime();
const DAY = 86_400_000;

function checkup(noteId: string, at: number, dismissed = false): ApplicationCheckupReminder {
  return { noteId, startVerseId: 59_001_022, endVerseId: 59_001_022, passageReference: 'James 1:22', remindAt: new Date(at).toISOString(), dismissed };
}

describe('planReminders', () => {
  it('starts today when the time is still ahead, tomorrow when it has passed', () => {
    expect(upcomingDailyTimes(9, 30, NOW)[0]).toEqual(new Date(2026, 11, 3, 9, 30));
    expect(upcomingDailyTimes(9, 0, NOW)[0]).toEqual(new Date(2026, 11, 4, 9, 0));
  });

  it('keeps the wall-clock time on every day, across months and the year', () => {
    const days = upcomingDailyTimes(7, 30, NOW);
    expect(days).toHaveLength(REMINDER_HORIZON_DAYS);
    expect(days.every((d) => d.getHours() === 7 && d.getMinutes() === 30)).toBe(true);
    expect(days.at(-1)).toEqual(new Date(2027, 0, 2, 7, 30));
  });

  it("carries each day's own promise, and goes out plain without one", async () => {
    const plan = await planReminders({
      schedule: { enabled: true, hour: 10, minute: 0 },
      checkups: [],
      now: NOW,
      promiseFor: async (day) => (day.getDate() === 3 ? { passageReference: 'Isaiah 41:10', words: 'Fear not.' } : null),
    });
    expect(plan[0]).toMatchObject({ id: 'daily-2026-12-3', title: 'Today’s promise · Isaiah 41:10', body: 'Fear not.' });
    expect(plan[1]?.title).toBe('A quiet moment');
    expect(new Set(plan.map((p) => p.id)).size).toBe(plan.length);
  });

  it('plans only checkups still ahead, the earliest first, within the OS limit', async () => {
    const many = Array.from({ length: 40 }, (_, i) => checkup(`n${i}`, NOW + (40 - i) * DAY));
    const plan = await planReminders({
      schedule: { enabled: false, hour: 10, minute: 0 },
      checkups: [...many, checkup('past', NOW - 1), checkup('done', NOW + 1, true)],
      now: NOW,
    });
    expect(plan).toHaveLength(MAX_SCHEDULED_CHECKUPS);
    expect(plan[0]).toMatchObject({ id: 'checkup-n39', target: { kind: 'checkup', verseId: 59_001_022 } });
    expect(MAX_SCHEDULED_CHECKUPS + REMINDER_HORIZON_DAYS).toBeLessThanOrEqual(64);
  });

  it('reads back only targets it wrote', () => {
    expect(parseReminderTarget({ kind: 'daily' })).toEqual({ kind: 'daily' });
    expect(parseReminderTarget({ kind: 'checkup', verseId: 1 })).toEqual({ kind: 'checkup', verseId: 1 });
    expect(parseReminderTarget({ kind: 'checkup' })).toBeNull();
    expect(parseReminderTarget(null)).toBeNull();
  });
});

describe('reminders store', () => {
  let localDevice: NodeLocalDeviceAdapter;
  let habits: HabitsRepository;
  let held: readonly PlannedNotification[];
  let replaced: number;
  let asked: number;
  let permission: NotificationPermission;
  let answer: NotificationPermission;
  let checkups: ApplicationCheckupReminder[];
  let fail: boolean;
  let punctual: boolean;

  const notifications: NotificationsAdapter = {
    getPermission: async () => permission,
    requestPermission: async () => {
      asked += 1;
      return (permission = answer);
    },
    isPunctual: async () => punctual,
    requestPunctual: async () => (punctual = true),
    replaceAll: async (planned) => {
      if (fail) throw new Error('refused');
      replaced += 1;
      held = planned;
    },
  };
  const build = (adapter: NotificationsAdapter | null = notifications) =>
    createRemindersStore({
      habits,
      notifications: adapter,
      listCheckups: async () => checkups,
      openPromises: async () => async () => ({ passageReference: 'Isaiah 41:10', words: 'Fear not.' }),
      now: () => NOW,
    });

  beforeEach(() => {
    localDevice = new NodeLocalDeviceAdapter();
    habits = new HabitsRepository({ localDevice, now: () => NOW });
    [held, replaced, asked, permission, answer, checkups, fail, punctual] = [[], 0, 0, 'undetermined', 'granted', [], false, true];
  });
  afterEach(() => localDevice.close());

  it('never asks at boot; asks when the reader turns the reminder on', async () => {
    const store = build();
    await store.getState().refresh();
    expect([asked, held.length]).toEqual([0, 0]);

    await store.getState().setSchedule({ enabled: true, hour: 10, minute: 0 });
    expect([asked, held.length]).toEqual([1, REMINDER_HORIZON_DAYS]);
    expect(store.getState().permission).toBe('granted');
  });

  it('follows the chosen time, drops the promise when asked to, and clears when paused', async () => {
    const store = build();
    await store.getState().setSchedule({ enabled: true, hour: 10, minute: 0 });
    await store.getState().setSchedule({ hour: 18 });
    expect(new Date(held[0]!.at).getHours()).toBe(18);
    expect(held[0]?.body).toBe('Fear not.');

    await store.getState().setSchedule({ withPromise: false });
    expect(held[0]?.title).toBe('A quiet moment');

    await store.getState().setSchedule({ enabled: false });
    expect(held).toEqual([]);
  });

  it('runs only the last of a quick run of changes, and leaves an unchanged plan alone', async () => {
    const store = build();
    await store.getState().setSchedule({ enabled: true, hour: 10, minute: 0 });
    replaced = 0;
    await Promise.all([store.getState().refresh(), store.getState().refresh()]);
    expect(replaced).toBe(0);

    await store.getState().setSchedule({ minute: 5 });
    await Promise.all([10, 15, 20].map((minute) => store.getState().setSchedule({ minute })));
    expect(new Date(held[0]!.at).getMinutes()).toBe((await habits.getReminderSchedule()).minute);
  });

  it('keeps the schedule when permission is refused, and schedules once it is given', async () => {
    answer = 'denied';
    const store = build();
    await store.getState().setSchedule({ enabled: true });
    expect(store.getState()).toMatchObject({ permission: 'denied', schedule: { enabled: true } });
    expect(held).toEqual([]);

    permission = 'granted'; // turned on in the phone's settings, then back to the app
    await store.getState().refresh();
    expect(held).toHaveLength(REMINDER_HORIZON_DAYS);
  });

  it('schedules the same plan again once on-time delivery is allowed', async () => {
    punctual = false;
    const store = build();
    await store.getState().setSchedule({ enabled: true, hour: 10, minute: 0 });
    expect([store.getState().punctual, replaced]).toEqual([false, 1]);
    await store.getState().askPunctual();
    expect([store.getState().punctual, replaced]).toEqual([true, 2]);
  });

  it('schedules a checkup while the daily reminder is off', async () => {
    const store = build();
    checkups = [checkup('n1', NOW + DAY)];
    await store.getState().checkupsChanged(true);
    expect(asked).toBe(1);
    expect(held.map((p) => p.id)).toEqual(['checkup-n1']);
  });

  it('reports a refusal by the OS as an AppError and tries again next time', async () => {
    const store = build();
    fail = true;
    await store.getState().setSchedule({ enabled: true });
    expect(store.getState().error?.code).toBe('NOTIFY_SCHEDULE_FAILED');
    fail = false;
    await store.getState().refresh();
    expect(store.getState().error).toBeNull();
    expect(held).toHaveLength(REMINDER_HORIZON_DAYS);
  });

  it('still saves the schedule on a platform without notifications', async () => {
    const store = build(null);
    await store.getState().setSchedule({ enabled: true });
    expect(store.getState()).toMatchObject({ permission: 'unsupported', error: null, schedule: { enabled: true } });
  });
});
