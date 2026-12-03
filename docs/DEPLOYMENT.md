# Deployment

This is the intended staging and release setup. No infrastructure provisioning, production change or migration is part of the initial audit.

| Deployable | Build/operation |
|---|---|
| Main API | Run `pnpm install --frozen-lockfile` inside `backend/`, then `pnpm build` and `pnpm start:prod`. Run `pnpm db:migrate` against a confirmed target and check `/health`. Keep the API on infrastructure that supports long-lived Socket.IO connections. |
| Places API | Build with `docker build -t outcasts-places ./places-api`. Set `PLACES_DATABASE_URL`, run `node dist/migrate.js` in the image with the migration role, and deploy on port 4001. Supply normal runtime database credentials, validate `/ready`, then run the controlled [import commands](PLACES_DATA_PIPELINE.md). |
| Web | Build with the public API origin. Keep App Router runtime, proxy and security configuration. Use a Next-compatible host such as Vercel. The existing CI builds web separately. |
| Capacitor demo | `cd capacitor && pnpm install && CAPACITOR_SERVER_URL=https://<web origin> pnpm sync && cd android && ./gradlew assembleDebug`. The app id is `app.outcasts.demo`, distinct from Expo's `app.travelboard.mobile`. The WebView only loads the configured HTTPS origin; without `CAPACITOR_SERVER_URL` the bundled launcher asks for the address on the device. See [capacitor/README.md](../capacitor/README.md). |
| Expo | Existing Android/iOS GitHub workflows are the starting point. Preserve identity and signing credentials. |

Main environment needs `DATABASE_URL`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `JWT_SECRET`, `JWT_REFRESH_SECRET`, Google OAuth configuration and `FRONTEND_URL`. Examples are in `backend/.env.example` and `places-api/.env.example`. Configure `RESEND_API_KEY`, a verified `MAIL_FROM`, `APP_WEB_URL` and optional `MAIL_REPLY_TO` for transactional links. Catalog reads use `PLACES_API_URL` and `PLACES_API_TIMEOUT_MS`. Set the same strong, randomly generated `PLACES_API_INTERNAL_KEY` on both servers to enable authenticated administration. Use `NEXT_PUBLIC_API_URL` for web and `EXPO_PUBLIC_API_URL` for Expo. Keep R2, mail, JWT and database credentials in server environments.

For private chat images, apply main migration `0015` and set `CHAT_R2_ENDPOINT`, `CHAT_R2_BUCKET`, `CHAT_R2_ACCESS_KEY_ID` and `CHAT_R2_SECRET_ACCESS_KEY` together. Use a private bucket with credentials scoped to object reads and writes. Keep public access disabled. With these values unset, local images are written to the private sibling of `UPLOAD_DIR` suffixed with `-chat-private`. When switching a deployed instance from disk to R2, copy existing objects to the same keys before the cutover. [Cloudflare R2 SDK setup](https://developers.cloudflare.com/r2/examples/aws/aws-sdk-js-v3/)

Before staging, confirm HTTPS app/API origins, credentialed CORS, OAuth callbacks, and cookie behavior. Add the Resend dashboard SPF and DKIM records for the sender domain, wait for verification, and deliver reset and invitation emails to test inboxes. [Resend domains](https://resend.com/docs/dashboard/domains/introduction)

Apply additive catalog and main migrations to disposable or staging databases, then deploy catalog and API before the dependent web version. Keep independent backups and record the applied migration journal and image manifest. Roll back binaries and disable the catalog adapter if needed while keeping additive data. Restore from an approved backup if recovery requires it. Run demo reset commands only on disposable development data.

## Expo Android APK on GitHub Actions

Use the **Build Android** workflow and select **release** for an APK with the JavaScript bundle included. It launches independently of Metro and uses the configured keystore when available. The workflow falls back to debug signing for personal testing. Successful runs upload `travel-board-android-apk` to the run summary for 14 days. Set `EXPO_PUBLIC_API_URL` as a repository secret. Clients with a custom web origin need `EXPO_PUBLIC_WEB_URL` at bundle time for board share links.

### Local Expo Android reference

Set `EXPO_PUBLIC_API_URL` to the running main API and `EXPO_PUBLIC_WEB_URL` to the public web app. Copy the relevant keys from `mobile/.env.example`. `GOOGLE_MAPS_ANDROID_KEY` configures the native Android map. An unconfigured build uses the saved place list and map links. OAuth needs the native client identifiers and the build signing certificate registered with Google.

Install the Android SDK Platform 36, Build Tools 36.0.0, platform-tools, NDK `27.1.12297006`, and CMake `3.22.1`. Use JDK 21 to match Android CI. In PowerShell, run these commands from `mobile/` with `ANDROID_HOME` and `JAVA_HOME` pointing to the installed SDK and JDK.

```powershell
pnpm install --frozen-lockfile
pnpm exec expo prebuild --platform android --no-install
Set-Location android
$env:NODE_ENV = 'production'
.\gradlew.bat :app:assembleRelease '-PreactNativeArchitectures=arm64-v8a,x86_64' --console=plain
```

Successful Gradle builds put the APK under `mobile/android/app/build/outputs/apk/release/`. Without a configured keystore the release build is signed with the local debug key, which is fine for demo installs and not for store distribution. `./gradlew assembleDebug` (without `NODE_ENV=production`) produces a Metro-dependent dev build instead. The generated project uses debug signing for local installation. Store distribution requires the existing release signing setup. Retain the package identifier `app.travelboard.mobile`. [Expo local production builds](https://docs.expo.dev/guides/local-app-production/)
