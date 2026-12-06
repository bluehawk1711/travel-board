# Deployment

Mobile development startup uses `start-dev.bat`. It establishes the configured ngrok API tunnel before starting Metro. If Metro is already running and the API address changes, restart Metro to receive the new build-time URL. Settings → Connection can override the URL on an installed app. An HTML ngrok 404 indicates an offline tunnel. Confirm `/health` returns the Nest API response before testing sign-in.

Native dependencies such as `expo-print` require a new APK from GitHub Actions. Metro reloads supply JavaScript changes. The board screen loads on older binaries and PDF export shows an update message when native printing is unavailable.

Before native compilation, the Android and iOS workflows run `pnpm check:native android` or `pnpm check:native apple`, followed by `pnpm test:pdf` and `pnpm test:canvas` in `mobile/`. These checks verify installed Expo packages are autolinked, route components have default exports, and print/share imports stay deferred. They also exercise the PDF helper with missing native modules and compile and execute serialized canvas maths using the installed Worklets plugin. The production Android and iOS workflows install the frozen lockfile without subsequently restoring an older `node_modules` tree.

If Metro retains a previously failed route import, stop the existing Metro process and run `pnpm --dir mobile start --clear` after updating the JavaScript. Install the newly built GitHub Actions APK to enable native printing. A missing native module during route import can also cause a secondary Router `ErrorBoundary` or missing-default-export error. Root and board routes expose the standard Router error boundary, while optional exports and notifications load inside their guarded actions. Native runtime acceptance remains with the owner; these checks do not launch a device or emulator.

This is the intended staging and release setup. No infrastructure provisioning, production change or migration is part of the initial audit.

| Deployable | Build/operation |
|---|---|
| Main API | Run `pnpm install --frozen-lockfile` inside `backend/`, then `pnpm build` and `pnpm start:prod`. Run `pnpm db:migrate` against a confirmed target and check `/health`. Keep the API on infrastructure that supports long-lived Socket.IO connections. |
| Places API | Build with `docker build -t outcasts-places ./places-api`. Set `PLACES_DATABASE_URL`, run `node dist/migrate.js` in the image with the migration role, and deploy on port 4001. Supply normal runtime database credentials, validate `/ready`, then run the controlled [import commands](PLACES_DATA_PIPELINE.md). |
| Web | Build with the public API origin. Keep App Router runtime, proxy and security configuration. Use a Next-compatible host such as Vercel. The existing CI builds web separately. |
| Capacitor demo | `cd capacitor && pnpm install && CAPACITOR_SERVER_URL=https://<web origin> pnpm sync && cd android && ./gradlew assembleDebug`. The app id is `app.outcasts.demo`, distinct from Expo's `com.outscout.app`. The WebView only loads the configured HTTPS origin; without `CAPACITOR_SERVER_URL` the bundled launcher asks for the address on the device. See [capacitor/README.md](../capacitor/README.md). |
| Expo | The Android and iOS GitHub workflows use `com.outscout.app`. Keep the configured signing credentials and use provisioning that matches this ID. |

Main environment needs `DATABASE_URL`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `JWT_SECRET`, `JWT_REFRESH_SECRET`, Google OAuth configuration and `FRONTEND_URL`. Examples are in `backend/.env.example` and `places-api/.env.example`. Configure `RESEND_API_KEY`, a verified `MAIL_FROM`, `APP_WEB_URL` and optional `MAIL_REPLY_TO` for transactional links. Catalog reads use `PLACES_API_URL` and `PLACES_API_TIMEOUT_MS`. Set the same strong, randomly generated `PLACES_API_INTERNAL_KEY` on both servers to enable authenticated administration. Use `NEXT_PUBLIC_API_URL` for web and `EXPO_PUBLIC_API_URL` for Expo. Keep R2, mail, JWT and database credentials in server environments.

For private chat images, apply main migration `0015` and set `CHAT_R2_ENDPOINT`, `CHAT_R2_BUCKET`, `CHAT_R2_ACCESS_KEY_ID` and `CHAT_R2_SECRET_ACCESS_KEY` together. Use a private bucket with credentials scoped to object reads and writes. Keep public access disabled. With these values unset, local images are written to the private sibling of `UPLOAD_DIR` suffixed with `-chat-private`. When switching a deployed instance from disk to R2, copy existing objects to the same keys before the cutover. [Cloudflare R2 SDK setup](https://developers.cloudflare.com/r2/examples/aws/aws-sdk-js-v3/)

Before staging, confirm HTTPS app/API origins, credentialed CORS, OAuth callbacks, and cookie behavior. Add the Resend dashboard SPF and DKIM records for the sender domain, wait for verification, and deliver reset and invitation emails to test inboxes. [Resend domains](https://resend.com/docs/dashboard/domains/introduction)

Apply additive catalog and main migrations to disposable or staging databases, then deploy catalog and API before the dependent web version. Keep independent backups and record the applied migration journal and image manifest. Roll back binaries and disable the catalog adapter if needed while keeping additive data. Restore from an approved backup if recovery requires it. Run demo reset commands only on disposable development data.

## Expo Android APK on GitHub Actions

Use the **Build Android** workflow and select **release** for an APK with the JavaScript bundle included. It launches independently of Metro and uses the configured keystore when available. The workflow falls back to debug signing for personal testing. Successful runs upload `travel-board-android-apk` to the run summary for 14 days. Set `EXPO_PUBLIC_API_URL` as a repository secret. Clients with a custom web origin need `EXPO_PUBLIC_WEB_URL` at bundle time for board share links.

Expo uses `com.outscout.app` as the Android application ID and the iOS bundle identifier. Existing installs under `app.travelboard.mobile` are a separate app identity. Android registers `com.outscout.app` for the OAuth return URL and continues to register `travelboard` for existing board links. Use the new ID when configuring the native Google OAuth clients. Android also requires the signing certificate SHA-1. Configure the corresponding `EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID` and `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` values for release builds. [Android application ID](https://developer.android.com/build/configure-app-module#set-application-id) and [Expo Google authentication configuration](https://docs.expo.dev/guides/google-authentication/#configure-google-project-for-android-and-ios).

## Local PostgreSQL on Windows

From the repository root, run the following commands with PostgreSQL installed. Set `-PostgresBin` if the binaries are installed outside the script’s default directory.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\setup-local-postgres.ps1
pnpm --dir backend db:migrate
pnpm --dir places-api build
pnpm --dir places-api db:migrate
pnpm --dir places-api seed:local
./start-dev.ps1 -NoMobile
```

The setup script creates the loopback cluster at `127.0.0.1:55432` with databases `outscout_app` and `outscout_places`. It writes connection strings to the ignored `backend/.env.local` and `places-api/.env` files when those files are missing. Check that both URLs point to the intended database before running migrations. Development backend migrations prefer the explicit `DATABASE_URL` in `backend/.env.local` over the `.env` that Drizzle Kit preloads. Use `NODE_ENV=production` with an explicit `DATABASE_URL` for an authorized hosted migration. Configure development Upstash credentials in the backend environment to keep local caches and counters isolated.

`start-dev.bat` starts the existing managed cluster before the servers when the effective development API URL targets `outscout_app` on loopback port 55432. It uses `scripts/setup-local-postgres.ps1 -StartOnly`, which does not initialize a cluster, create databases, run migrations, or replace environment files. Run the full setup command above once on a new machine. Pass `-PostgresBin` to the launcher for a different PostgreSQL installation directory. Hosted URLs and production settings never trigger a local database start.

The launcher checks a real SQL connection using `node backend/scripts/dev-database.cjs` and stops if it fails. The check follows Nest's `.env.local`, `.env` and process-environment precedence without printing credentials. `start-dev.bat -Check` only describes the plan. An API `/health` response checks process liveness; it does not prove the database is available. After a reboot, a stopped local cluster can therefore produce HTTP 500 on login while `/health` still returns 200.

`seed:local` reads approved photos and place records from the ignored `tmp/places-import/` folder. See [Places data pipeline](PLACES_DATA_PIPELINE.md) to prepare the files on a fresh machine. The command only writes to the loopback `outscout_places` database. Use `PLACES_DEV_PHOTO_BASE` if a local device needs to load the photos through the development machine’s LAN address. Use the approved R2 publishing pipeline on hosted instances.

Check the main API at `http://localhost:4000/explore?sort=newest&limit=20&offset=0` and the catalog at `http://localhost:4001/ready`. Main migration `0017` supplies `boards.archived_at`. A database that is behind the current Drizzle journal can answer `/health` while returning 500 for discovery queries.

Local development uses Open-Meteo for weather. Release environments need a licensed or self-hosted Open-Meteo-compatible `WEATHER_API_URL` and, when required, a server-only `WEATHER_API_KEY`. [Open-Meteo pricing and terms](https://open-meteo.com/en/pricing)

## Trip planning services

Apply app migrations 0019 through 0021 and catalog migration 0002 before upgrading the API and clients. Keep the full backend build output, including `dist/shared`, with `pnpm start:prod` as the entry point. `0021_travel_workspace` is additive and has been applied to the local development database. Confirm the migration journal before deploying against a hosted database.

Set `ROUTING_API_URL` for driving and optionally `ROUTING_WALKING_API_URL` and `ROUTING_CYCLING_API_URL` for a self-hosted or approved OSRM service using each profile. `ROUTING_API_TIMEOUT_MS` controls the deadline. Unconfigured modes show schematic connections and keep maps and editing usable. Verify real distance, travel time and route-corridor suggestions on a known trip. [OSRM HTTP API](https://project-osrm.org/docs/v5.24.0/api/)

Public itinerary links use the web origin at `/itineraries/:token`. Keep the token page and API response private and non-cacheable at the proxy layer so revocation takes effect on the next request. Owner-approved publication options determine what the snapshot includes.

Trip reminders appear in the notification list. They use UTC dates and the hourly backend scheduler.

## Mobile development tunnel

Set `EXPO_PUBLIC_API_URL` in `mobile/.env` to your ngrok HTTPS origin. With ngrok installed and authenticated, `start-dev.bat` waits for the local NestJS API and starts that exact origin on port 4000. It prints the tunnel status after the public `/health` returns the local API response. Logs are in `tmp/ngrok.out.log` and `tmp/ngrok.err.log`. Existing healthy tunnels are reused.

Use `-NoTunnel` to keep local development private or `-Tunnel` to request the account's default ngrok domain when Expo has no ngrok URL configured. If Expo already saved a different address in **Settings → Connection**, update the saved address or select **Use build default**. An HTTP 404 with `ERR_NGROK_3200` identifies an offline ngrok endpoint. [ngrok error reference](https://ngrok.com/docs/errors/err_ngrok_3200)

With the local catalog running, Expo loads local seed photos through the main API tunnel. Keep both servers running while browsing the seeded catalog.
