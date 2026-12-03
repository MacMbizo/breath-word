// FR-107 / FR-304 / FR-505 — keep the phone's scheduled reminders current, and follow a tapped one.
import { useEffect } from 'react';
import { AppState } from 'react-native';

import * as Notifications from 'expo-notifications';
import { useRootNavigationState, useRouter } from 'expo-router';

import { parseReminderTarget, type CoreRuntime } from '@breath-and-word/core';

import { useCoreRuntime } from './CoreRuntime';

/** Renew the schedule at start and on every return (new days, a new time zone, a changed permission). */
export function useReminderRefresh(runtime: CoreRuntime | null): void {
  useEffect(() => {
    if (runtime === null) return undefined;
    const refresh = () => void runtime.stores.reminders.getState().refresh();
    refresh();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    return () => subscription.remove();
  }, [runtime]);
}

/** Open today's promise, or the passage a checkup looks back on. Lives in the root layout, because the
 *  app can reopen on a screen outside the tabs; a tap that starts the app waits for the navigator. */
export function useReminderTaps(): void {
  const router = useRouter();
  const runtime = useCoreRuntime();
  const ready = useRootNavigationState()?.key !== undefined;
  const response = Notifications.useLastNotificationResponse();

  useEffect(() => {
    if (!ready || response === null || response === undefined) return;
    const target = parseReminderTarget(response.notification.request.content.data);
    Notifications.clearLastNotificationResponse();
    if (target === null) return;
    if (target.kind === 'daily') {
      router.navigate('/pray');
      return;
    }
    void (async () => {
      const reader = runtime.stores.reader.getState();
      if (reader.location === null && reader.translations.length === 0) await reader.loadTranslations();
      const { location, translations } = runtime.stores.reader.getState();
      const source = location ?? translations[0];
      router.push({
        pathname: '/study',
        params: {
          verse: String(target.verseId),
          tab: 'inductive',
          ...(source === undefined ? {} : { pack: source.packId, translation: source.translationCode }),
        },
      });
    })();
  }, [ready, response, router, runtime]);
}
