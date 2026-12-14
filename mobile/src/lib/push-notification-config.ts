export const PUSH_NOTIFICATION_CHANNEL_ID = 'outscout-updates';

/** Omit `sound`: Expo Android channels treat a sound string as a bundled file. */
export function androidPushChannelOptions(importance: number) {
  return {
    name: 'Outscout updates',
    importance,
    vibrationPattern: [0, 180, 100, 180],
    lightColor: '#ED5E39',
  };
}
