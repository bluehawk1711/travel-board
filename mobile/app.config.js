const appJson = require('./app.json');

/**
 * Single dynamic Expo config. Keep it as the only `app.config.*` file: Expo
 * resolves `.ts` before `.js`, so a second config file silently shadows this
 * one (that is exactly how the Google Maps key stopped being injected).
 */
module.exports = ({ config } = {}) => {
  const base = appJson.expo ?? config ?? {};

  // Google Maps SDK key for react-native-maps. The config plugin bakes it into
  // the native manifest, while `extra.googleMapsApiKey` lets the runtime fall
  // back to the list view instead of an empty tile grid when no key is set.
  const mapsKey =
    process.env.GOOGLE_MAPS_API_KEY ||
    process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY ||
    '';

  // Native Google sign-in on iOS needs the reversed client-id URL scheme.
  const iosGoogleClientId = (process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID || '').trim();
  const googleClientSuffix = '.apps.googleusercontent.com';
  const iosUrlScheme = iosGoogleClientId.endsWith(googleClientSuffix)
    ? `com.googleusercontent.apps.${iosGoogleClientId.slice(0, -googleClientSuffix.length)}`
    : 'com.googleusercontent.apps.outscout-development';

  const mapsPlugin = [
    'react-native-maps',
    { androidGoogleMapsApiKey: mapsKey, iosGoogleMapsApiKey: mapsKey },
  ];
  const nameOf = (plugin) => (Array.isArray(plugin) ? plugin[0] : plugin);

  const plugins = (base.plugins ?? []).map((plugin) =>
    nameOf(plugin) === 'react-native-maps' ? mapsPlugin : plugin,
  );
  if (!plugins.some((plugin) => nameOf(plugin) === 'react-native-maps')) {
    plugins.push(mapsPlugin);
  }
  if (!plugins.some((plugin) => nameOf(plugin) === 'react-native-nitro-google-signin')) {
    plugins.push(['react-native-nitro-google-signin', { iosUrlScheme }]);
  }

  return {
    ...base,
    plugins,
    extra: {
      ...(base.extra ?? {}),
      googleMapsApiKey: mapsKey,
    },
    ios: {
      ...(base.ios ?? {}),
      config: {
        ...(base.ios?.config ?? {}),
        googleMapsApiKey: mapsKey,
      },
    },
    android: {
      ...(base.android ?? {}),
      // Keeps the screen resized above the keyboard (keyboard behaviour the
      // chat composer relies on).
      softwareKeyboardLayoutMode: 'resize',
      config: {
        ...(base.android?.config ?? {}),
        googleMaps: {
          ...(base.android?.config?.googleMaps ?? {}),
          apiKey: mapsKey,
        },
      },
    },
  };
};
