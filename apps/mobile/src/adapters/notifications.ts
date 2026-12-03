// NotificationsAdapter (B3 §4.3) — local reminders through expo-notifications (FR-107 / FR-304 /
// FR-505). Everything is scheduled on the device with the OS alarm service, so it arrives while the
// app is closed and after a restart. No push token is ever requested.
//
// Android 12+ holds ordinary alarms back for up to an hour. On-time delivery needs "Alarms &
// reminders", which the reader allows in the phone's settings (off by default since Android 14).

import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import type { NotificationPermission, NotificationsAdapter } from '@breath-and-word/core';

const CHANNEL_ID = 'gentle-reminders';

// Show a reminder that falls due while the app is open, too.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

function toPermission(status: Notifications.NotificationPermissionsStatus): NotificationPermission {
  if (status.granted) return 'granted';
  return status.canAskAgain ? 'undetermined' : 'denied';
}

/** Android 13+ only shows the permission prompt once the app has a channel. */
async function ensureChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
    name: 'Gentle reminders',
    description: 'Your daily reminder and the checkups you set',
    importance: Notifications.AndroidImportance.DEFAULT,
  });
}

export function createNotificationsAdapter(): NotificationsAdapter {
  return {
    async getPermission() {
      return toPermission(await Notifications.getPermissionsAsync());
    },

    async requestPermission() {
      await ensureChannel();
      return toPermission(
        await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true, allowBadge: false } }),
      );
    },

    async isPunctual() {
      return Platform.OS !== 'android' || (await Notifications.getExactAlarmPermissionsAsync()).granted;
    },

    async requestPunctual() {
      return Platform.OS !== 'android' || (await Notifications.requestExactAlarmPermissionsAsync()).granted;
    },

    async replaceAll(planned) {
      await ensureChannel();
      await Notifications.cancelAllScheduledNotificationsAsync();
      await Promise.all(
        planned.map((item) =>
          Notifications.scheduleNotificationAsync({
            identifier: item.id,
            content: { title: item.title, body: item.body, data: { ...item.target } },
            trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: item.at, channelId: CHANNEL_ID },
          }),
        ),
      );
    },
  };
}
