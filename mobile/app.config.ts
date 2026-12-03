import type { ExpoConfig } from 'expo/config';

import appJson from './app.json';

/**
 * Dynamic Expo config: app.json as-is, plus optional build-time secrets that
 * must never be committed (AGENTS §10).
 *
 * `GOOGLE_MAPS_ANDROID_KEY` enables the Google Maps SDK for Android — without
 * it the Explore/board maps show no tiles and the keyless SDK can crash the
 * Explore screen. The key lives in `mobile/.env` for local builds and in the
 * `GOOGLE_MAPS_ANDROID_KEY` repository secret for CI. When unset (or empty)
 * the resolved config is identical to app.json, so nothing changes for
 * builds that don't provide a key yet.
 */
const config: ExpoConfig = { ...appJson.expo } as unknown as ExpoConfig;
config.android = { ...config.android, softwareKeyboardLayoutMode: 'resize' };

const mapsKey = process.env.GOOGLE_MAPS_ANDROID_KEY?.trim();
config.extra = {
  ...config.extra,
  googleMapsAndroidKeyConfigured: Boolean(mapsKey),
};
if (mapsKey) {
  config.android = {
    ...config.android,
    config: {
      ...config.android?.config,
      googleMaps: { apiKey: mapsKey },
    },
  };
}

export default config;
