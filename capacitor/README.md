# Outcasts Android demo (Capacitor)

CAP-01 packaging of the web app as an installable Android demo. It is a separate
project with its own application id (`app.outcasts.demo`), so it can be installed
next to the Expo app (`app.travelboard.mobile`).

## What it is

The web app is server-rendered (Next.js App Router). A static export would lose
public board pages, image optimization and auth cookies, so the demo loads a
deployed Outcasts web app inside a hardened Capacitor WebView instead.

- `www/` is the bundled launcher. It is only shown when no server address was
  baked in; it lets an operator point the installed demo at any HTTPS server.
- Navigation to the configured origin stays in the WebView. Anything else
  (Google sign-in, external links) opens in the system browser.
- Cleartext and mixed content are disabled; the address must be `https`.
- File inputs (covers, avatars, chat photos) use the platform picker, and the
  Android back button walks the WebView history before leaving the app.

## Build

Requirements: JDK 17+ and the Android SDK (`ANDROID_HOME` or
`android/local.properties`).

```bash
cd capacitor
pnpm install

# Option A — bake the deployed web address into the APK
CAPACITOR_SERVER_URL=https://outcasts.example.com pnpm sync

# Option B — ship the launcher and set the address on the device
pnpm sync

cd android && ./gradlew assembleDebug
```

The APK is written to
`capacitor/android/app/build/outputs/apk/debug/app-debug.apk` and installs with:

```bash
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
```

Prefer a release build for demos:

```bash
cd capacitor/android && ./gradlew assembleRelease
```

## Known limitations

- Google OAuth cannot complete inside an embedded WebView (Google blocks it), so
  it is handed to the system browser. Email/password sign-in works in the app.
- The demo is a wrapper, not an offline build: without network it shows the
  WebView error page.
- Push notifications and native share sheets are the Expo app's job (MOB-01).
