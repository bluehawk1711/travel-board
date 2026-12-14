import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';

const HAPTICS_KEY = 'preferences.hapticsEnabled';
const MIN_HAPTIC_INTERVAL_MS = 35;

export type HapticFeedback =
  | 'selection'
  | 'soft'
  | 'light'
  | 'medium'
  | 'rigid'
  | 'pickup'
  | 'success'
  | 'warning'
  | 'error';

let enabled = true;
let revision = 0;
let lastFeedbackAt = 0;

export async function loadHapticsPreference(): Promise<boolean> {
  const currentRevision = revision;
  try {
    const value = await AsyncStorage.getItem(HAPTICS_KEY);
    if (revision === currentRevision && value !== null) enabled = value !== 'false';
  } catch {
    // Haptics default to enabled when local preference storage is unavailable.
  }
  return enabled;
}

export async function setHapticsPreference(value: boolean): Promise<void> {
  revision += 1;
  enabled = value;
  try {
    await AsyncStorage.setItem(HAPTICS_KEY, String(value));
  } catch {
    // Keep the in-memory preference for this app session.
  }
}

export function hapticFeedback(feedback: HapticFeedback): void {
  if (!enabled || Platform.OS === 'web') return;
  const now = Date.now();
  if (now - lastFeedbackAt < MIN_HAPTIC_INTERVAL_MS) return;
  lastFeedbackAt = now;

  try {
    const android = Haptics.AndroidHaptics;
    const androidEffect = {
      selection: android.Segment_Tick,
      soft: android.Virtual_Key,
      light: android.Context_Click,
      medium: android.Gesture_End,
      rigid: android.Long_Press,
      pickup: android.Drag_Start,
      success: android.Confirm,
      warning: android.Reject,
      error: android.Reject,
    }[feedback];
    const result = Platform.OS === 'android' && typeof Haptics.performAndroidHapticsAsync === 'function'
      ? Haptics.performAndroidHapticsAsync(androidEffect).catch(() => {
          if (enabled) return Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        })
      :
      feedback === 'selection'
        ? Haptics.selectionAsync()
        : feedback === 'success' || feedback === 'warning' || feedback === 'error'
          ? Haptics.notificationAsync(
              feedback === 'success'
                ? Haptics.NotificationFeedbackType.Success
                : feedback === 'warning'
                  ? Haptics.NotificationFeedbackType.Warning
                  : Haptics.NotificationFeedbackType.Error,
            )
          : Haptics.impactAsync(
              feedback === 'soft'
                ? Haptics.ImpactFeedbackStyle.Soft
                : feedback === 'light'
                  ? Haptics.ImpactFeedbackStyle.Light
                  : feedback === 'medium' || feedback === 'pickup'
                    ? Haptics.ImpactFeedbackStyle.Medium
                    : Haptics.ImpactFeedbackStyle.Rigid,
            );
    void result.catch(() => {});
  } catch {
    // Unsupported devices and native haptic failures must not interrupt UI.
  }
}

void loadHapticsPreference();
