// NotificationsAdapter (B3 §4.3) — local reminders as Windows scheduled toasts, held by Windows so
// they arrive while the app is closed (`src-tauri/src/notifications.rs`).

import type { AppErrorFallback, NotificationPermission, NotificationsAdapter } from '@breath-and-word/core';
import { callCommand } from './invoke';

const FALLBACK: AppErrorFallback = {
  code: 'NOTIFY_SCHEDULE_FAILED',
  domain: 'NOTIFY',
  retryPolicy: 'USER_ACTION',
  userMessage: 'Your reminder is saved, but this computer did not accept it. Please try again.',
};

export function createNotificationsAdapter(): NotificationsAdapter {
  const getPermission = () => callCommand<NotificationPermission>('notifications_permission', {}, FALLBACK);
  return {
    getPermission,
    // Windows has no prompt to show: notifications are on unless turned off in Settings.
    requestPermission: getPermission,
    isPunctual: async () => true,
    requestPunctual: async () => true,
    async replaceAll(planned) {
      await callCommand('notifications_replace_all', { planned: planned.map(({ title, body, at }) => ({ title, body, at })) }, FALLBACK);
    },
  };
}
