import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  type NotificationPreferenceKey,
  type NotificationPreferences,
} from '../../../shared/index';

export function isNotificationPreferenceEnabled(
  preferences: NotificationPreferences | null | undefined,
  key: NotificationPreferenceKey | undefined,
): boolean {
  if (!key) return true;
  return preferences?.[key] ?? DEFAULT_NOTIFICATION_PREFERENCES[key];
}
