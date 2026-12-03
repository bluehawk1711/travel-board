import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Outscout Android demo (CAP-01).
 *
 * The web app is server-rendered (Next.js App Router), so a static export would
 * lose the public board pages, image optimization and auth cookies. The demo
 * therefore loads the deployed web app in a hardened WebView.
 *
 * `CAPACITOR_SERVER_URL` is baked in at sync time:
 *
 *   CAPACITOR_SERVER_URL=https://outcasts.example.com pnpm sync
 *
 * When it is not set, the app opens the bundled launcher (`www/index.html`),
 * which lets an operator point the installed demo at a server without a
 * rebuild. Everything that leaves the app (Google sign-in, external links)
 * opens in the system browser, and the WebView never allows mixed content.
 */
const serverUrl = process.env.CAPACITOR_SERVER_URL?.trim();
const host = serverUrl ? new URL(serverUrl).host : null;

const config: CapacitorConfig = {
  appId: 'app.outcasts.demo',
  appName: 'Outscout Demo',
  webDir: 'www',
  ...(serverUrl
    ? {
        server: {
          url: serverUrl,
          cleartext: false,
          // Same-origin navigation stays inside the WebView; anything else
          // (OAuth, external links) is handed to the system browser.
          allowNavigation: host ? [host] : [],
        },
      }
    : {}),
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    SplashScreen: {
      backgroundColor: '#FAF8F3',
      showSpinner: false,
      launchAutoHide: true,
      launchShowDuration: 500,
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#FAF8F3',
    },
  },
};

export default config;
