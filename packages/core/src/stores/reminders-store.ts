// FR-107 / FR-304 / FR-505 — headless reminders: the daily schedule, the OS permission, and the
// notifications the OS holds for us. Screens change the schedule here; nothing else schedules.

import { createStore, type StoreApi } from 'zustand/vanilla';

import type { NotificationPermission, NotificationsAdapter } from '../adapters';
import { planReminders, type ReminderPromise } from '../domain/reminder-plan';
import type { ApplicationCheckupReminder } from '../domain/types';
import { asAppError, type AppError, type AppErrorFallback } from '../errors/AppError';
import { normalizeReminderSchedule, type HabitsRepository, type ReminderSchedule } from '../repositories/habits-repository';

const SCHEDULE_FAILURE: AppErrorFallback = {
  code: 'NOTIFY_SCHEDULE_FAILED',
  domain: 'NOTIFY',
  retryPolicy: 'USER_ACTION',
  userMessage: 'Your reminder is saved, but this device did not accept it. Please try again.',
};

const PUNCTUAL_FAILURE: AppErrorFallback = {
  code: 'NOTIFY_SCHEDULE_FAILED',
  domain: 'NOTIFY',
  retryPolicy: 'USER_ACTION',
  userMessage: 'That setting could not be opened. Your reminder still works, but may come late.',
};

const LOAD_FAILURE: AppErrorFallback = {
  code: 'DB_OPERATION_FAILED',
  domain: 'DB',
  retryPolicy: 'USER_ACTION',
  userMessage: 'Your reminder could not be read or saved on this device. Please try again.',
};

export interface RemindersState {
  readonly schedule: ReminderSchedule | null;
  readonly permission: NotificationPermission;
  /** False when the OS may deliver late (see `NotificationsAdapter.isPunctual`). */
  readonly punctual: boolean;
  readonly error: AppError | null;
  /** Read the schedule and permission, then renew what the OS holds. Call at boot and on return to the app. */
  refresh(): Promise<void>;
  /** Change part of the schedule; turning it on asks for permission when the OS has not been asked. */
  setSchedule(patch: Partial<ReminderSchedule>): Promise<void>;
  /** Ask the OS for on-time delivery, then schedule again under the new rule. */
  askPunctual(): Promise<void>;
  /** Renew the OS list because a checkup changed; `ask` requests permission if one is waiting. */
  checkupsChanged(ask: boolean): Promise<void>;
}

export type RemindersStore = StoreApi<RemindersState>;

export interface CreateRemindersStoreOptions {
  readonly habits: HabitsRepository;
  /** Absent on a platform that cannot show notifications; the store then reports `unsupported`. */
  readonly notifications: NotificationsAdapter | null;
  readonly listCheckups: () => Promise<readonly ApplicationCheckupReminder[]>;
  /** A lookup for the promises of the coming days, or `null` when no promise pack is installed. */
  readonly openPromises: () => Promise<((day: Date) => Promise<ReminderPromise | null>) | null>;
  readonly now?: () => number;
}

export function createRemindersStore(options: CreateRemindersStoreOptions): RemindersStore {
  const { habits, notifications, listCheckups, openPromises } = options;
  const now = options.now ?? Date.now;
  /** One job at a time: an older plan must never land after a newer one. */
  let queue: Promise<void> = Promise.resolve();
  let latest = 0;
  let askWaiting = false;
  /** The plan the OS holds, so an unchanged one is not scheduled again. */
  let applied: string | null = null;

  return createStore<RemindersState>((set, get) => {
    const apply = async (ask: boolean): Promise<void> => {
      const schedule = get().schedule ?? (await habits.getReminderSchedule());
      set({ schedule });
      if (notifications === null) return;

      const checkups = await listCheckups();
      const wanted = schedule.enabled || checkups.some((c) => !c.dismissed && Date.parse(c.remindAt) > now());
      let permission = await notifications.getPermission();
      if (ask && wanted && permission === 'undetermined') permission = await notifications.requestPermission();
      const punctual = await notifications.isPunctual();
      set({ permission, punctual });
      if (permission !== 'granted') {
        applied = null;
        return;
      }

      const promiseFor = schedule.enabled && schedule.withPromise ? await openPromises() : null;
      const plan = await planReminders({ schedule, checkups, now: now(), ...(promiseFor === null ? {} : { promiseFor }) });
      // Alarms keep the precision they were set with, so a change of rule schedules them again.
      const key = JSON.stringify([punctual, plan]);
      if (key !== applied) {
        applied = null;
        await notifications.replaceAll(plan);
        applied = key;
      }
    };

    const enqueue = (ask: boolean): Promise<void> => {
      const job = (latest += 1);
      askWaiting ||= ask;
      queue = queue.then(async () => {
        // Tapping a stepper quickly queues many jobs; only the last one needs to run.
        if (job !== latest) return;
        const asking = askWaiting;
        askWaiting = false;
        try {
          await apply(asking);
          set({ error: null });
        } catch (err) {
          set({ error: asAppError(err, SCHEDULE_FAILURE) });
        }
      });
      return queue;
    };

    return {
      schedule: null,
      permission: notifications === null ? 'unsupported' : 'undetermined',
      punctual: true,
      error: null,
      refresh: () => enqueue(false),
      async setSchedule(patch) {
        try {
          // Shown at once, so a second quick tap on a stepper counts on from the first.
          const schedule = normalizeReminderSchedule({ ...(get().schedule ?? (await habits.getReminderSchedule())), ...patch });
          set({ schedule, error: null });
          await habits.setReminderSchedule(schedule);
        } catch (err) {
          set({ error: asAppError(err, LOAD_FAILURE) });
          return;
        }
        await enqueue(get().schedule?.enabled === true);
      },
      async askPunctual() {
        try {
          await notifications?.requestPunctual();
        } catch (err) {
          set({ error: asAppError(err, PUNCTUAL_FAILURE) });
          return;
        }
        await enqueue(false);
      },
      checkupsChanged: (ask) => enqueue(ask),
    };
  });
}
