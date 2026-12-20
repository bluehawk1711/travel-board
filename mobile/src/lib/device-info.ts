import Constants from 'expo-constants';
import { Platform } from 'react-native';

export interface SessionDeviceMeta {
  deviceName: string;
  platform: string;
}

/** Device label + platform sent with sign-in so the sessions list can name it. */
export function getSessionDeviceMeta(): SessionDeviceMeta {
  const platform = Platform.OS;
  if (platform === 'web') {
    return { deviceName: 'Web browser', platform: 'web' };
  }
  const configured = Constants.deviceName?.trim();
  const fallback = platform === 'ios' ? 'iPhone' : 'Android device';
  return { deviceName: configured || fallback, platform };
}
