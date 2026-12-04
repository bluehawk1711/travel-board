import type { ExpoConfig } from 'expo/config';

import appJson from './app.json';

const config: ExpoConfig = { ...appJson.expo } as unknown as ExpoConfig;
config.android = { ...config.android, softwareKeyboardLayoutMode: 'resize' };

export default config;
