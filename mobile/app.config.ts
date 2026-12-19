import type { ExpoConfig } from 'expo/config';

import appJson from './app.json';

const config: ExpoConfig = { ...appJson.expo } as unknown as ExpoConfig;
config.android = { ...config.android, softwareKeyboardLayoutMode: 'resize' };

const iosGoogleClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID?.trim();
const googleClientSuffix = '.apps.googleusercontent.com';
const iosUrlScheme = iosGoogleClientId?.endsWith(googleClientSuffix)
  ? `com.googleusercontent.apps.${iosGoogleClientId.slice(0, -googleClientSuffix.length)}`
  : 'com.googleusercontent.apps.outscout-development';

config.plugins = [
  ...(config.plugins ?? []),
  ['react-native-nitro-google-signin', { iosUrlScheme }],
];

export default config;
