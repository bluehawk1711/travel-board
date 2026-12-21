# Deployment

For a step-by-step deployment guide covering the Main API and Places API on Render, the web host, Expo and Capacitor builds, Cloudinary/R2 storage, migrations and every environment variable, see [RENDER_DEPLOYMENT.md](RENDER_DEPLOYMENT.md).

Mobile development startup uses `start-dev.bat`. It establishes the configured ngrok API tunnel before starting Metro. If Metro is already running and the API address changes, restart Metro to receive the new build-time URL. Settings → Connection can override the URL on an installed app. An HTML ngrok 404 indicates an offline tunnel. Confirm `/health` returns the Nest API response before testing sign-in.

Native dependencies such as `expo-print` require a new APK from GitHub Actions. Metro reloads supply JavaScript changes. The board screen loads on older binaries and PDF export shows an update message when native printing is unavailable.

The optional plan cover camera uses the existing `expo-camera` module. The current Expo config declares photo capture permission and disables Android audio recording permission for the camera. A native rebuild embeds those permission settings. Library and catalog cover selection are also available.

Before native compilation, the Android and iOS workflows run `pnpm check:native android` or `pnpm check:native apple`, followed by `pnpm test:pdf`, `pnpm test:canvas`, `pnpm test:api` and `pnpm test:notifications` in `mobile/`. These checks verify installed Expo packages are autolinked, route components have default exports, and print/share imports stay deferred. They also exercise the PDF helper with missing native modules, compile and execute serialized canvas maths using the installed Worklets plugin, and validate notification channel configuration without launching the app. The production Android and iOS workflows install the frozen lockfile without subsequently restoring an older `node_modules` tree.

Push setup uses the `outscout-updates` channel declared by the `expo-notifications` config plugin. The app creates that Android channel before it requests an Expo token; a new native build is required to embed a changed default channel in the manifest. Expo push tokens are sent through Expo Push Service. Set the optional server-side `EXPO_ACCESS_TOKEN` only when Expo Push Security is enabled. Direct FCM tokens require `FCM_SERVICE_ACCOUNT_JSON` or the equivalent individual FCM variables. The FCM v1 gateway accepts one device token per request, so backend delivery sends separately with bounded concurrency. No custom Android sound asset is configured: the channel uses Android's system default sound. Existing Android channels retain OS-controlled user settings; the app uses a new channel ID for this configuration.

If Metro retains a previously failed route import, stop the existing Metro process and run `pnpm --dir mobile start --clear` after updating the JavaScript. Install the newly built GitHub Actions APK to enable native printing. A missing native module during route import can also cause a secondary Router `ErrorBoundary` or missing-default-export error. Root and board routes expose the standard Router error boundary, while optional exports and notifications load inside their guarded actions. Native runtime acceptance remains with the owner; these checks do not launch a device or emulator.

The mobile app uses a flat `node_modules` tree (`nodeLinker: hoisted` in `mobile/pnpm-workspace.yaml`) so Metro resolves packages such as `zustand` from real folders instead of pnpm symlinks. After a dependency or config change, stop every running Metro process and run `pnpm --dir mobile start --clear`; a debug dev-build APK from GitHub Actions does not bundle JavaScript, so rebuilding the APK does not fix a local Metro resolution error. If the error persists, delete `mobile/node_modules`, then run `pnpm --dir mobile install --frozen-lockfile` and restart Metro with clearing. Do not run two Metro processes on the same port.

This is the intended staging and release setup. No infrastructure provisioning, production change or migration is part of the initial audit.

| Deployable | Build/operation |
|---|---|
| Main API | Run `pnpm install --frozen-lockfile` inside `backend/`, then `pnpm build` and `pnpm start:prod`. Run `pnpm db:migrate` against a confirmed target and check `/health`. Keep the API on infrastructure that supports long-lived Socket.IO connections. |
| Places API | Build with `docker build -t outcasts-places ./places-api`. Set `PLACES_DATABASE_URL`, run `node dist/migrate.js` in the image with the migration role, and deploy on port 4001. Supply normal runtime database credentials, validate `/ready`, then run the controlled [import commands](PLACES_DATA_PIPELINE.md). |
| Web | Build with the public API origin. Keep App Router runtime, proxy and security configuration. Use a Next-compatible host such as Render Web Service or Vercel; run `pnpm install --frozen-lockfile && pnpm build` and start with `pnpm start`. Set `NEXT_PUBLIC_API_URL` at build time and rebuild after it changes. The existing CI builds web separately. |
| Capacitor demo | `cd capacitor && pnpm install && CAPACITOR_SERVER_URL=https://<web origin> pnpm sync && cd android && ./gradlew assembleDebug`. The app id is `app.outcasts.demo`, distinct from Expo's `com.outscout.app`. The WebView only loads the configured HTTPS origin; without `CAPACITOR_SERVER_URL` the bundled launcher asks for the address on the device. See [capacitor/README.md](../capacitor/README.md). |
| Expo | The Android and iOS GitHub workflows use `com.outscout.app`. Keep the configured signing credentials and use provisioning that matches this ID. |

Main environment needs `DATABASE_URL`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `JWT_SECRET`, `JWT_REFRESH_SECRET`, Google OAuth configuration and `FRONTEND_URL`. Examples are in `backend/.env.example` and `places-api/.env.example`. Configure `RESEND_API_KEY`, a verified `MAIL_FROM`, `APP_WEB_URL` and optional `MAIL_REPLY_TO` for transactional links. Catalog reads use `PLACES_API_URL` and `PLACES_API_TIMEOUT_MS`. Set the same strong, randomly generated `PLACES_API_INTERNAL_KEY` on both servers to enable authenticated administration. Configure `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` and optional `CLOUDINARY_FOLDER` on the Main API so public uploads use Cloudinary instead of ephemeral local disk. Use `NEXT_PUBLIC_API_URL` for web and `EXPO_PUBLIC_API_URL` and `EXPO_PUBLIC_WEB_URL` for Expo. Keep Cloudinary, R2, mail, JWT and database credentials in server environments.

Google Places API (New) is the primary and only remote provider. TomTom and OpenTripMap were removed. The local catalog remains first, and mobile discovery merges Google Places results. OpenStreetMap remains the fallback for the legacy Main API `/places/search`, `/places/details` and `/places/photo` routes; `PLACES_PROVIDER` defaults to `google`, and if `GOOGLE_PLACES_API_KEY` is missing or `PLACES_PROVIDER=osm`, those legacy routes use OpenStreetMap. Full local and production setup is in **Google Places setup** below and in [RENDER_DEPLOYMENT.md](RENDER_DEPLOYMENT.md).

Google Places API (New) activation requires `GOOGLE_PLACES_NEW_ENABLED=true`, `GOOGLE_PLACES_NEW_API_KEY`, the shared `PLACES_API_INTERNAL_KEY`, and catalog migrations `0003` and `0004`. Request caps default to 15,000 monthly, 500 daily, 3,000 monthly per user and 100 daily per user; zero values use the defaults. Provider responses are no-store. Catalog and paid-provider caching is disabled; the only Places API process cache is the bounded free Wikipedia GeoSearch photo fallback (24 h hits, 10 min misses, 500 entries). Set `WIKIMEDIA_USER_AGENT` for the import CLI and this runtime fallback, and allow the Places service outbound HTTPS to `en.wikipedia.org` and `*.wikimedia.org`.

For retained private chat images, apply main migration `0015` and optionally set `CHAT_R2_ENDPOINT`, `CHAT_R2_BUCKET`, `CHAT_R2_ACCESS_KEY_ID` and `CHAT_R2_SECRET_ACCESS_KEY` together. Use a private bucket with credentials scoped to object reads and writes and keep public access disabled. If R2 is absent or a write fails, the backend uses Cloudinary authenticated storage when Cloudinary is configured; if neither is configured, it uses the private sibling of `UPLOAD_DIR` suffixed with `-chat-private`. When switching a deployed instance between stores, copy existing objects before cutover. New public chat image uploads remain intentionally disabled and return HTTP 410. [Cloudflare R2 SDK setup](https://developers.cloudflare.com/r2/examples/aws/aws-sdk-js-v3/)

Before staging, confirm HTTPS app/API origins, credentialed CORS, OAuth callbacks, and cookie behavior. Add the Resend dashboard SPF and DKIM records for the sender domain, wait for verification, and deliver reset and invitation emails to test inboxes. [Resend domains](https://resend.com/docs/dashboard/domains/introduction)

For production image storage, set all three Cloudinary values together on the Main API. Public uploads (`POST /uploads/image`) use Cloudinary first; without Cloudinary they use local disk and need a persistent disk. Catalog publishing (`pnpm import:places publish`) still requires Cloudflare R2 because it verifies the stored WebP at a public R2 URL before writing the catalog. Web maps use OpenFreeMap/MapLibre with no key. Android uses Google Maps through `react-native-maps`, including the redesigned Scoutboard map with List/Map modes and ordered stops, so set `GOOGLE_MAPS_API_KEY` or `EXPO_PUBLIC_GOOGLE_MAPS_API_KEY` before a native Android build. Web maps use MapLibre/OpenFreeMap. Push delivery uses Expo Push Service with optional `EXPO_ACCESS_TOKEN`, or direct FCM with a Firebase service account; web push is not implemented. Full setup for web hosting, Expo/Capacitor builds, GitHub Actions secrets and every external service is in [RENDER_DEPLOYMENT.md](RENDER_DEPLOYMENT.md).

Apply additive catalog and main migrations to disposable or staging databases, then deploy catalog and API before the dependent web version. Keep independent backups and record the applied migration journal and image manifest. Roll back binaries and disable the catalog adapter if needed while keeping additive data. Restore from an approved backup if recovery requires it. Run demo reset commands only on disposable development data.

## Expo Android AAB and APK on GitHub Actions

Use **Build Android Production** on `main` to produce the signed Play Store AAB. The workflow is attached to the GitHub Actions environment named `production` and reads these four signing secrets from **Settings → Environments → production → Environment secrets**. The standard Android APK workflow still reads its repository-level signing secrets.

Manual production dispatch exposes a required `version_code` input, defaulting to `104`. The value is validated as a positive integer and applied to the generated Expo Gradle project after prebuild. The Android APK and Capacitor workflows expose the same input and update their respective native projects. Tag-triggered production builds use the checked-in Expo default `104`; choose a higher unused value for each Play release.

| Secret | Value |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | Base64 of the release upload keystore. |
| `ANDROID_KEYSTORE_PASSWORD` | Password that opens the keystore. |
| `ANDROID_KEY_ALIAS` | Alias of the private upload key. |
| `ANDROID_KEY_PASSWORD` | Password that unlocks the private key. |

Both Android workflows read `GOOGLE_MAPS_API_KEY` from the repository secret `GOOGLE_MAPS_API_KEY` (also set it in the `production` environment if that environment restricts secrets). The production workflow verifies the key, checks the bundle's signing certificate before uploading the `travel-board-android-aab` artifact, and prints the upload certificate SHA-1 in the run summary. CI is restored to the original upload keystore with SHA-1 `44:97:12:4E:F2:27:95:97:3B:6B:E6:C8:EC:CD:45:94:3A:71:25:B0`, matching the previously accepted AAB. The original private PKCS#12 and current-user DPAPI password backup are stored outside the repository at `C:\Users\Dell\AppData\Local\Outscout\AndroidSigning\`. A local copy is at `mobile/outscout-upload.p12`; its path, type, alias and passwords are in the ignored `mobile/.env`. `mobile/.gitignore` excludes the keystore, and the root ignore rules exclude `.env`. Keep these backups private; never commit them.

Google OAuth Android clients require the Android package and the SHA-1 fingerprint. For this upload certificate use package `com.outscout.app` and enter only `44:97:12:4E:F2:27:95:97:3B:6B:E6:C8:EC:CD:45:94:3A:71:25:B0` in the SHA-1 field; do not paste the SHA-256 fingerprint or the `SHA1:` label. When the app is installed from Play with Play App Signing enabled, also register the Play App Signing certificate's SHA-1 from Play Console's App integrity page; it differs from the upload key. Native Android Credential Manager resolves the registered client from the package and signing certificate, so no Android client ID environment variable is required. The app sends an ID token with the Web client ID as audience to the API. [GitHub Actions secrets](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-secrets) · [Android app signing](https://developer.android.com/studio/publish/app-signing) · [Google Android client authentication](https://developers.google.com/android/guides/client-auth)

The current public origins are stored as GitHub Actions repository variables (`EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_WEB_URL`, `NEXT_PUBLIC_API_URL`) and mirrored to the existing workflow secrets because the Android, iOS and web workflows still read `secrets.*`. Server-only values belong in the separate `production-server` environment: database URLs, Google Places key, Upstash token and `PLACES_API_INTERNAL_KEY` are secrets; `PLACES_API_URL`, `FRONTEND_URL` and the Upstash REST URL are variables. Android builds also need the repository secret `GOOGLE_MAPS_API_KEY`. These GitHub values do not update Render's runtime environment; Render remains the source of truth until a server deployment workflow is added. Do not pass server credentials into client builds.

Use the **Build Android** workflow and select **release** for an APK with the JavaScript bundle included. It launches independently of Metro and requires the configured release keystore; it fails instead of producing a debug-signed release if any signing secret is missing. Successful runs upload `travel-board-android-apk` for 14 days. Set `EXPO_PUBLIC_API_URL` as a repository secret. Clients with a custom web origin need `EXPO_PUBLIC_WEB_URL` at bundle time for board share links.

Expo uses `com.outscout.app` as the Android application ID and the iOS bundle identifier. Existing installs under `app.travelboard.mobile` are a separate app identity. Register the Android OAuth client with package `com.outscout.app` and the signing certificate SHA-1; keep `travelboard` for existing board deep links. The app requests a native Google ID token and sends it to the API, where its audience is checked against the Web client ID. Configure `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` for Android and iOS builds, and `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` for iOS builds. Expo derives the iOS URL scheme from the iOS client ID during prebuild. [Android application ID](https://developer.android.com/build/configure-app-module#set-application-id) and [Expo Google authentication configuration](https://docs.expo.dev/guides/google-authentication/#configure-google-project-for-android-and-ios).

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

After the main migration `0018_discovery_banners` and an image-backed Places catalog are available, run `pnpm --dir backend db:seed-banners`. It reads `PLACES_API_URL` (default `http://localhost:4001`) and writes three curated rows to the main `discovery_banners` table with a transaction and fixed IDs. The operation inserts missing seed rows only; it does not overwrite or delete admin-managed edits. Run it after catalog import and before opening the admin banner manager on a new environment. Published places must use their production HTTPS photo URLs before seeding a hosted database.

The dev launcher now waits for the main API and Places catalog proxy before starting Expo. It checks the configured ngrok origin before Metro launches and does not start Expo against a known-offline API or tunnel. Existing Metro processes must be restarted if the configured API origin changes.

Check the main API at `http://localhost:4000/explore?sort=newest&limit=20&offset=0` and the catalog at `http://localhost:4001/ready`. Main migration `0017` supplies `boards.archived_at`. A database that is behind the current Drizzle journal can answer `/health` while returning 500 for discovery queries.

Local development uses Open-Meteo for weather. Release environments need a licensed or self-hosted Open-Meteo-compatible `WEATHER_API_URL` and, when required, a server-only `WEATHER_API_KEY`. [Open-Meteo pricing and terms](https://open-meteo.com/en/pricing)

## Google Places setup (web, mobile and API)

The web app and mobile app never call Google Places directly. Clients call the Main API, which proxies to the dedicated Places API; only the Places API holds `GOOGLE_PLACES_NEW_API_KEY`. The server-selected provider route defaults to Google. Removed provider route values fall back to Google.

### 1. Places API (`places-api/.env`, or Render service `outscout-places`)

```dotenv
PLACES_DATABASE_URL=<same-style Neon URL as PLACES_DATABASE_URL, separate catalog database recommended>
PLACES_API_INTERNAL_KEY=<long random secret shared with the Main API>
GOOGLE_PLACES_NEW_ENABLED=true
GOOGLE_PLACES_NEW_API_KEY=<server-only Google Places API (New) key>
GOOGLE_PLACES_NEW_MONTHLY_REQUEST_CAP=15000
GOOGLE_PLACES_NEW_DAILY_REQUEST_CAP=500
GOOGLE_PLACES_NEW_USER_MONTHLY_REQUEST_CAP=3000
GOOGLE_PLACES_NEW_USER_DAILY_REQUEST_CAP=100
WIKIMEDIA_USER_AGENT=OutscoutPlaces/1.0 (https://outscout.app; ops@outscout.app)
```

Optional route variables `PLACES_SUGGEST_PROVIDER`, `PLACES_DISCOVER_PROVIDER` and `PLACES_NEARBY_PROVIDER` accept only `google`; `PLACES_DISCOVERY_PROVIDER` is accepted as an alias. Do not set `PLACES_CACHE_MB`; catalog and paid-provider caching is disabled. The only Places process cache is the bounded free Wikipedia GeoSearch photo fallback. Apply catalog migrations `0003` and `0004` before enabling (`pnpm --dir places-api build && pnpm --dir places-api db:migrate`, or Render pre-deploy `node dist/migrate.js`). Restart the Places API after changing these values. Its startup log prints the active `routing` values.

Google demo keys exclude place photos. Use a standard billed Google Cloud key with Places API (New) enabled for `photoName` and Place Photos media.

### 2. Main API (`backend/.env` / `backend/.env.local`, or Render service `outscout-api`)

```dotenv
PLACES_API_URL=http://127.0.0.1:4001
PLACES_API_INTERNAL_KEY=<same key as the Places API>
PLACES_PROVIDER=google
GOOGLE_PLACES_API_KEY=<legacy Google fallback key>
```

Use the public HTTPS Places API origin for `PLACES_API_URL` in production. Without `PLACES_API_INTERNAL_KEY` (or when the keys differ), `/places/catalog/provider/*` returns HTTP 503. Provider proxy calls use `PLACES_PROVIDER_TIMEOUT_MS` (default 10,000 ms). Legacy OpenStreetMap fallback needs no key. Restart the Main API after changing these values.

### 3. Web and Android

`NEXT_PUBLIC_API_URL` must point to the Main API (`http://localhost:4000` locally or `https://<main-api-host>` in production). Do not put Google Places keys in web or mobile variables. Rebuild the Next.js web app when `NEXT_PUBLIC_API_URL` changes.

For the Android map, set `GOOGLE_MAPS_API_KEY` (preferred; or `EXPO_PUBLIC_GOOGLE_MAPS_API_KEY`) to a Google Maps SDK for Android key and rebuild the native app. GitHub Android builds read `GOOGLE_MAPS_API_KEY` from the repository secret of the same name. Without a key, Android shows the map fallback.

### 4. Verify

1. `GET http://127.0.0.1:4001/health` and `/ready` return 200.
2. A direct routed Suggest request returns `"provider":"google"`:

```bash
curl -X POST http://127.0.0.1:4001/internal/provider-route/suggest \
  -H "Authorization: Bearer $PLACES_API_INTERNAL_KEY" \
  -H "X-Outscout-User: 11111111-1111-4111-8111-111111111111" \
  -H "Content-Type: application/json" \
  -d '{"query":"Amber Fort","sessionId":"22222222-2222-4222-8222-222222222222","maxResults":3}'
```

3. Restart the Main API and Places API, then search on the web `/places` page, a board place picker or mobile Search. Results are attributed to Google and details load from `/places/provider`.
4. For a published catalog place without a stored photo, request its catalog detail and photos routes through the Main API; expect the attributed free Wikipedia GeoSearch thumbnail when outbound HTTPS and `WIKIMEDIA_USER_AGENT` are configured. A missing fallback never fails the catalog response.
5. Check the provider usage counter: `GET https://<places-api-host>/internal/usage/providers` with the shared internal key. A 503 from a provider route means a missing or unset route, wrong shared key, wrong `PLACES_API_URL`, exhausted cap, invalid Google key or timeout. Check the Places API log lines `Places provider configuration loaded` and `providerFailure` for the cause.

## Trip planning services

Apply app migrations through `0040` and catalog migrations through `0004` before upgrading the API and clients. Migration `0031` adds blocking, moderation reports and private saved places. Migration `0032` stores optional account onboarding selections. Migration `0033` adds nullable local start and end times to existing plans. Migration `0034` stores per-member board push mute preferences. Migration `0040` drops the removed `users.username` column; production was at `0039` on 2026-12-21 and needs `0040` before username-removal code is deployed. Catalog migrations `0003` and `0004` add provider usage accounting. Keep the full backend build output, including `dist/shared`, with `pnpm start:prod` as the entry point. The app and catalog schemas were verified on local loopback databases. Confirm the migration journal and backup recovery before applying to staging or hosted databases. Google activation requires `GOOGLE_PLACES_NEW_ENABLED=true`, `GOOGLE_PLACES_NEW_API_KEY` and the shared `PLACES_API_INTERNAL_KEY`; provider routes default to Google.

Set `ROUTING_API_URL` for driving and optionally `ROUTING_WALKING_API_URL` and `ROUTING_CYCLING_API_URL` for a self-hosted or approved OSRM service using each profile. `ROUTING_API_TIMEOUT_MS` controls the deadline. Unconfigured modes show schematic connections and keep maps and editing usable. Verify real distance, travel time and route-corridor suggestions on a known trip. [OSRM HTTP API](https://project-osrm.org/docs/v5.24.0/api/)

Public itinerary links use the web origin at `/itineraries/:token`. Keep the token page and API response private and non-cacheable at the proxy layer so revocation takes effect on the next request. Owner-approved publication options determine what the snapshot includes.

Trip reminders appear in the notification list. They use UTC dates and the hourly backend scheduler.

## Mobile development tunnel

Set `EXPO_PUBLIC_API_URL` in `mobile/.env` to your ngrok HTTPS origin. With ngrok installed and authenticated, `start-dev.bat` waits for the local NestJS API and starts that exact origin on port 4000. It prints the tunnel status after the public `/health` returns the local API response. Logs are in `tmp/ngrok.out.log` and `tmp/ngrok.err.log`. Existing healthy tunnels are reused.

Use `-NoTunnel` to keep local development private or `-Tunnel` to request the account's default ngrok domain when Expo has no ngrok URL configured. If Expo already saved a different address in **Settings → Connection**, update the saved address or select **Use build default**. An HTTP 404 with `ERR_NGROK_3200` identifies an offline ngrok endpoint. [ngrok error reference](https://ngrok.com/docs/errors/err_ngrok_3200)

With the local catalog running, Expo loads local seed photos through the main API tunnel. Keep both servers running while browsing the seeded catalog.
