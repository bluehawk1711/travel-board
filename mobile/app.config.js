const appJson = require('./app.json');

module.exports = ({ config } = {}) => {
  const base = appJson.expo ?? config ?? {};
  const mapsKey =
    process.env.GOOGLE_MAPS_API_KEY ??
    process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY ??
    '';
  const mapsPlugin = [
    'react-native-maps',
    {
      androidGoogleMapsApiKey: mapsKey,
      iosGoogleMapsApiKey: mapsKey,
    },
  ];
  const plugins = (base.plugins ?? []).map((plugin) => {
    const name = Array.isArray(plugin) ? plugin[0] : plugin;
    return name === 'react-native-maps' ? mapsPlugin : plugin;
  });
  if (!plugins.some((plugin) => (Array.isArray(plugin) ? plugin[0] : plugin) === 'react-native-maps')) {
    plugins.push(mapsPlugin);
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
