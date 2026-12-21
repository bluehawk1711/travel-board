# Deployment guide — Render, web, mobile and all services

This guide deploys the two backend services on Render, the Next.js web app, the Expo app, the Capacitor demo and every external service the app uses.

| Service | Repository root | Runtime | Public URL example | Health check |
|---|---|---|---|---|
| Main API (`backend`) | `backend` | Node | `https://outscout-api.onrender.com` | `/health` |
| Places API (`places-api`) | `places-api` | Docker | `https://outscout-places-api.onrender.com` | `/ready` |
| Web (`web`) | `web` | Node (Render) or Next.js (Vercel) | `https://outscout-web.onrender.com` | `/` |
| Expo (`mobile`) | `mobile` | GitHub Actions / local native build | Android app `com.outscout.app` | Owner device check |
| Capacitor demo (`capacitor`) | `capacitor` | GitHub Actions / Gradle | APK `app.outcasts.demo` | Owner device check |


> Never commit real values from `.env` files. Add secrets only in the Render dashboard. Root `.gitignore` excludes `.env`, `backend/.env` and `places-api/.env`. Render does not read a repository `.env` file at runtime; every value below must also exist in the Render service environment.

---

## 1. Prerequisites

Create these accounts before starting:

1. **Render** — https://dashboard.render.com
2. **Neon PostgreSQL** — https://neon.tech
   - One database for the Main API (`DATABASE_URL`).
   - A separate database or Neon project for the Places API (`PLACES_DATABASE_URL`).
3. **Upstash Redis** — https://console.upstash.com
   - Copy the REST URL and REST token. The backend needs both to start.
4. **Google OAuth** — https://console.cloud.google.com
   - Web client ID and secret.
   - Authorized redirect URI: `https://<main-api-host>/auth/google/callback`.
   - Authorized JavaScript origin: your web origin, for example `https://outscout-web.onrender.com` or your Vercel domain.
5. **Resend** (password reset and email links) — https://resend.com
   - API key and a verified sender domain/address.
6. **Cloudinary** — https://cloudinary.com
   - Cloud name, API key and API secret from **Dashboard → Product Environment Credentials**.
8. **Cloudflare R2** (optional) — used by the catalog import CLI and as optional storage for retained private chat images.
   - If R2 is absent or fails, configured Cloudinary storage handles runtime image storage. The catalog import CLI still needs R2; Cloudinary does not replace it for catalog publication.
9. **Open-Meteo-compatible weather endpoint** (optional).
   - Local development uses Open-Meteo. Use a licensed or self-hosted endpoint for release.
10. **OSRM routing endpoint** (optional) — for real driving, walking and cycling routes.
11. **Web host** — a Render Web Service or Vercel project for `web/`.
12. **GitHub Actions repository secrets** — for web, Expo and Capacitor builds.
13. **Firebase Cloud Messaging** (optional) — service account for direct FCM device tokens.
14. **Maps** — web uses MapLibre / OpenFreeMap with no key; allow clients to load vector tiles from `https://tiles.openfreemap.org`. Expo Android uses Google Maps via `react-native-maps` and needs `GOOGLE_MAPS_API_KEY` on GitHub Android builds. The optional free Wikipedia GeoSearch photo fallback needs no key; allow the Places API outbound HTTPS to `en.wikipedia.org` and `*.wikimedia.org` and set `WIKIMEDIA_USER_AGENT`.

---

## 2. Deploy order

Deploy in this order:

1. Create the two Neon databases.
2. Apply the Places API schema and deploy the Places API service.
3. Apply the Main API schema and deploy the Main API service.
4. Configure the Main API with the final Places API URL.
5. Deploy the web host and set its exact origin as `FRONTEND_URL` on the Main API.
6. Configure GitHub Actions secrets and build the Expo and Capacitor clients with the final API and web origins.
8. Verify migrations, health checks, admin login, public image uploads and push/email delivery.

---

## 3. Places API on Render (Docker)

### 3.1 Service settings

In Render choose **New → Web Service**, connect the repository and set:

| Field | Value |
|---|---|
| Name | `outscout-places-api` |
| Branch | `main` |
| Root Directory | `places-api` |
| Runtime / Language | **Docker** |
| Dockerfile Path | `./Dockerfile` |
| Docker Build Context | `.` |
| Health Check Path | `/ready` |
| Instance Type | Paid instance recommended (Free sleeps and has limited resources) |

The Dockerfile builds TypeScript, prunes dev dependencies, exposes port `4001` and starts with:

```bash
node dist/main.js
```

Render injects its own `PORT`. Do not force `PORT=4001` on Render.

### 3.2 Pre-deploy migration command

Set **Pre-Deploy Command** to:

```bash
node dist/migrate.js
```

This runs `places-api/src/migrate.ts` from the built image and applies every migration in `places-api/drizzle/` to `PLACES_DATABASE_URL`.

If the pre-deploy command is unavailable for your plan, run the migration from your machine:

```bash
cd places-api
pnpm install --frozen-lockfile
pnpm build
PLACES_DATABASE_URL="postgresql://..." pnpm db:migrate
```


### 3.3 Places API environment variables

Add these in **Environment → Environment Variables**.

| Variable | Required | Example / notes |
|---|---|---|
| `PLACES_DATABASE_URL` | Yes | `postgresql://user:password@host/neondb?sslmode=require` — the **separate** Neon database for the catalog |
| `PLACES_API_INTERNAL_KEY` | Yes for Google provider and admin | Long random secret, same value on Main API and Places API |
| `GOOGLE_PLACES_NEW_ENABLED` | Yes for Google | `true` |
| `GOOGLE_PLACES_NEW_API_KEY` | Yes for Google | Server-only Google Places API (New) key from a billed Google Cloud project. Demo keys exclude place photos. |
| `GOOGLE_PLACES_NEW_MONTHLY_REQUEST_CAP` | No | Optional override; defaults to `15000`; `0` uses the default |
| `GOOGLE_PLACES_NEW_DAILY_REQUEST_CAP` | No | Optional override; defaults to `500`; `0` uses the default |
| `GOOGLE_PLACES_NEW_USER_MONTHLY_REQUEST_CAP` | No | Optional override; defaults to `3000`; `0` uses the default |
| `GOOGLE_PLACES_NEW_USER_DAILY_REQUEST_CAP` | No | Optional override; defaults to `100`; `0` uses the default |
| `PLACES_SUGGEST_PROVIDER` | No | Leave unset or set `google`; Google is the default |
| `PLACES_DISCOVER_PROVIDER` | No | Leave unset or set `google`; `PLACES_DISCOVERY_PROVIDER` is accepted as an alias |
| `PLACES_NEARBY_PROVIDER` | No | Leave unset or set `google` |
| `WIKIMEDIA_USER_AGENT` | Recommended | Identifies your project and contact for Wikimedia requests: the catalog import CLI and the runtime free Wikipedia GeoSearch photo fallback. Use a descriptive value with an operator contact. `WIKIPEDIA_USER_AGENT` is accepted as a fallback name. |
| `R2_ENDPOINT` | Import CLI only | Cloudflare R2 S3 endpoint |
| `R2_BUCKET` | Import CLI only | Public catalog image bucket |
| `R2_PUBLIC_BASE_URL` | Import CLI only | Public HTTPS base URL for catalog images |
| `R2_ACCESS_KEY_ID` | Import CLI only | Scoped R2 key |
| `R2_SECRET_ACCESS_KEY` | Import CLI only | Scoped R2 secret |

Do **not** set `PORT` manually. Render assigns it. Catalog and paid-provider caching is disabled; do not set `PLACES_CACHE_MB`. The only Places API process cache is the bounded free Wikipedia GeoSearch photo fallback (500 entries; 24-hour hits, 10-minute misses); restarting clears it. Allow outbound HTTPS to `en.wikipedia.org` and `*.wikimedia.org` for that fallback.

### 3.4 Google Places activation


Google demo keys from https://developers.google.com/maps/demo-key exclude place photos, reviews and some content. Use a standard Google Cloud Places API (New) key with billing enabled for photo names and Place Photos media.

### 3.5 Optional Places catalog import

The catalog starts empty after migrations. To publish real places and photos, follow [PLACES_DATA_PIPELINE.md](PLACES_DATA_PIPELINE.md) on a machine with the import variables configured:

```bash
cd places-api
pnpm install --frozen-lockfile
pnpm build
pnpm import:places prepare
# Review tmp/places-import/index.html and write approvals.txt
pnpm import:places publish
```

Use a separate shell environment for the import CLI. Do not put Wikimedia or R2 secrets in client environments. The publish command requires `R2_ENDPOINT`, `R2_BUCKET`, `R2_PUBLIC_BASE_URL`, `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY`; it verifies the uploaded WebP bytes at the public URL before writing the catalog. Cloudinary is used by the Main API for app uploads and is not a substitute for R2 in this CLI. Catalog reads are pass-through, so a publish is visible without a restart. Restarting the Places API only clears the bounded Wikipedia fallback cache.

### 3.6 Verify Places API

```bash
curl https://<places-api-host>/health
# {"status":"ok"}

curl https://<places-api-host>/ready
# {"status":"ready"} — 503 means the catalog database is not ready
```


```bash
curl -H "Authorization: Bearer $PLACES_API_INTERNAL_KEY" \
  https://<places-api-host>/internal/usage/providers
```

The response shows monthly and daily request counts by operation. It does not include monetary cost.

For a published catalog place without a stored photo, check its photos/detail route through the Main API and confirm the returned Wikipedia fallback includes `Wikipedia · <article>` attribution and source/license URLs. If no fallback appears, check `WIKIMEDIA_USER_AGENT`, outbound HTTPS to `en.wikipedia.org` and `*.wikimedia.org`, and whether a similar article title exists within 10 km; fallback failures are intentionally non-fatal.

Test a routed Suggest request directly:

```bash
curl -X POST https://<places-api-host>/internal/provider-route/suggest \
  -H "Authorization: Bearer $PLACES_API_INTERNAL_KEY" \
  -H "x-outscout-user: 11111111-1111-4111-8111-111111111111" \
  -H "Content-Type: application/json" \
  -d '{
    "query": "Amber Fort",
    "sessionId": "22222222-2222-4222-8222-222222222222",
    "latitude": 26.9855,
    "longitude": 75.8513,
    "maxResults": 5
  }'
```



---

## 4. Main API on Render (Node)

### 4.1 Service settings

In Render choose **New → Web Service**, connect the repository and set:

| Field | Value |
|---|---|
| Name | `outscout-api` |
| Branch | `main` |
| Root Directory | `backend` |
| Runtime / Language | **Node** |
| Build Command | `pnpm install --frozen-lockfile && pnpm build` |
| Start Command | `pnpm start:prod` |
| Health Check Path | `/health` |
| Instance Type | Paid instance recommended (Free sleeps; scheduled reminders and WebSockets are unreliable on Free) |

`pnpm start:prod` runs `node dist/backend/src/main`. Keep the full Nest build output, including `dist/backend/src` and `dist/shared` if present.

Render provides `PORT` automatically. The API listens on `process.env.PORT`.

WebSockets are used for board and chat updates. Render Web Services support long-lived Socket.IO connections when the instance stays awake. Do not use a static site or serverless function runtime for the Main API.

### 4.2 Pre-deploy migration command

Set **Pre-Deploy Command** to:

```bash
pnpm db:migrate
```

Set `NODE_ENV=production` in the service environment so Drizzle Kit ignores any local override file. The migration command applies every migration in `backend/drizzle/` through `0040`.

Alternatively, apply migrations from your machine with the production URL in `backend/.env`:

```bash
cd backend
pnpm install --frozen-lockfile
NODE_ENV=production pnpm db:migrate
```

The managed database in `backend/.env` is at migration `0039` after the 2026-12-21 auth repair. Migration `0040` drops `users.username`; run `NODE_ENV=production pnpm db:migrate` before deploying code that no longer maps that column. Local `backend/.env.local` already includes `0040`. If `/auth/login` or `/auth/refresh` returns a query error, check the applied migration count first.

### 4.3 Main API environment variables

#### Required in production

| Variable | Example / notes |
|---|---|
| `NODE_ENV` | `production` |
| `DATABASE_URL` | Neon PostgreSQL connection string for the Main API, with TLS enabled |
| `UPSTASH_REDIS_REST_URL` | Upstash REST URL |
| `UPSTASH_REDIS_REST_TOKEN` | Upstash REST token |
| `JWT_SECRET` | Long random secret, at least 32 characters |
| `JWT_REFRESH_SECRET` | Different long random secret, at least 32 characters |
| `FRONTEND_URL` | Exact web origin, for example `https://outscout-web.onrender.com` — no trailing slash |
| `GOOGLE_CLIENT_ID` | Google OAuth web client ID |
| `GOOGLE_CLIENT_SECRET` | Google OAuth web client secret |
| `GOOGLE_CALLBACK_URL` | `https://<main-api-host>/auth/google/callback` |
| `PLACES_API_URL` | `https://<places-api-host>` — no trailing slash |

`FRONTEND_URL` controls both OAuth redirects and CORS. CORS allows only this exact origin. If the web app uses a different origin, set this value to that origin.

#### Recommended for production

| Variable | Example / notes |
|---|---|
| `PLACES_API_TIMEOUT_MS` | `5000` (default is `1500` ms) |
| `PLACES_PROVIDER_TIMEOUT_MS` | `10000` (default is `10000` ms; provider routes need more time than catalog reads) |
| `LOG_LEVEL` | `info` |
| `APP_WEB_URL` | Public web origin used in email links. Falls back to `FRONTEND_URL`. |
| `RESEND_API_KEY` | Resend API key |
| `MAIL_FROM` | Verified sender, for example `Outscout <noreply@your-domain.com>` |
| `MAIL_REPLY_TO` | Optional reply-to address |
| `CLOUDINARY_CLOUD_NAME` | Cloudinary cloud name |
| `CLOUDINARY_API_KEY` | Cloudinary API key |
| `CLOUDINARY_API_SECRET` | Cloudinary API secret |
| `CLOUDINARY_FOLDER` | Optional folder, default `outscout` |
| `ADMIN_USER_IDS` | Comma-separated bootstrap admin UUIDs. The seeded admin also has `admin_staff=true`. |

#### Optional upload and storage variables

| Variable | Notes |
|---|---|
| `UPLOAD_DIR` | Local disk upload directory. On Render use a persistent disk (for example `/var/data/uploads`) or use Cloudinary. Default is `./uploads`, which is ephemeral. |
| `CHAT_R2_ENDPOINT` | Cloudflare R2 S3 endpoint. Set all four R2 values together. |
| `CHAT_R2_BUCKET` | Private R2 bucket name |
| `CHAT_R2_ACCESS_KEY_ID` | R2 access key ID |
| `CHAT_R2_SECRET_ACCESS_KEY` | R2 secret access key |

Storage precedence:

- **Public uploads** (`POST /uploads/image`): Cloudinary when all three Cloudinary values are set; otherwise local disk under `UPLOAD_DIR`.
- **Private chat images**: R2 when all four R2 values are set. If R2 is not configured, Cloudinary is used. If R2 is configured but a write fails, Cloudinary is used as the fallback. If neither is configured, private local disk is used.
- Chat images are private. Cloudinary stores them as authenticated assets and the backend serves them only after a conversation membership check.

#### Optional provider and integration variables

| Variable | Notes |
|---|---|
| `PLACES_PROVIDER` | Legacy `/places/*` provider. Default `google`; set `osm` to force the keyless OpenStreetMap fallback. Google requires a server-side `GOOGLE_PLACES_API_KEY`. |
| `GOOGLE_PLACES_API_KEY` | Legacy Google Places key only. Do not expose to clients. |
| `OSM_CONTACT_EMAIL` | Contact address added to the legacy Nominatim User-Agent |
| `WEATHER_API_URL` | Open-Meteo-compatible forecast endpoint |
| `WEATHER_API_KEY` | Optional server-only weather key |
| `ROUTING_API_URL` | OSRM driving profile base URL |
| `ROUTING_WALKING_API_URL` | Optional OSRM walking profile base URL |
| `ROUTING_CYCLING_API_URL` | Optional OSRM cycling profile base URL |
| `EXPO_ACCESS_TOKEN` | Only when Expo Push Security is enabled |
| `FCM_SERVICE_ACCOUNT_JSON` | Firebase service-account JSON for direct FCM tokens |
| `FCM_PROJECT_ID` | Alternative to `FCM_SERVICE_ACCOUNT_JSON` |
| `FCM_CLIENT_EMAIL` | Alternative to `FCM_SERVICE_ACCOUNT_JSON` |
| `FCM_PRIVATE_KEY` | Alternative to `FCM_SERVICE_ACCOUNT_JSON`; keep newline characters escaped for Render |

Do not set `PORT` manually. Do not add server secrets to `NEXT_PUBLIC_*` or `EXPO_PUBLIC_*` variables.

### 4.4 Persistent disk for local uploads

If Cloudinary is not used, add a Render **Persistent Disk** to the Main API:

| Setting | Value |
|---|---|
| Mount Path | `/var/data/uploads` |
| Size | Smallest paid size that fits your files |

Then set `UPLOAD_DIR=/var/data/uploads`.

A disk pins the service to one instance. Multiple Main API instances must not share a local disk. Cloudinary is recommended so the service can scale without a disk.

### 4.5 Verify Main API

```bash
curl https://<main-api-host>/health
# Hello World!

curl -I https://<main-api-host>/docs
# 200 OK — Swagger UI
```

Check the web origin CORS preflight:

```bash
curl -i -X OPTIONS https://<main-api-host>/auth/login \
  -H "Origin: https://<web-origin>" \
  -H "Access-Control-Request-Method: POST"
```

The response must include `Access-Control-Allow-Origin: https://<web-origin>` and `Access-Control-Allow-Credentials: true`.

If login or refresh fails with `Failed query ... users` or `relation ... does not exist`, resend the Main API deploy after the migration pre-deploy command succeeds, or run `NODE_ENV=production pnpm db:migrate` from `backend/`.

---

## 5. Cloudinary setup

1. Create or open a Cloudinary account at https://cloudinary.com.
2. Open **Dashboard → Product Environment Credentials**.
3. Copy:
   - Cloud name → `CLOUDINARY_CLOUD_NAME`
   - API key → `CLOUDINARY_API_KEY`
   - API secret → `CLOUDINARY_API_SECRET`
4. Optionally set `CLOUDINARY_FOLDER=outscout`.
5. Add all three credentials to the Main API service on Render. Set all three together or none.
6. Redeploy the Main API.
7. Upload a cover, avatar or profile banner from the app. The returned URL must start with `https://res.cloudinary.com/<cloud-name>/`.
8. Verify the app renders that returned Cloudinary URL after reload.

The public chat image send endpoint (`POST /chat/conversations/:id/images`) is intentionally disabled and returns HTTP 410. Cloudinary's authenticated delivery is used only by the private chat media service for retained private images when R2 is absent or fails. Existing private images are served through the authenticated backend image route, not a public Cloudinary URL.

Cloudinary handles uploads up to the existing 5 MB image limit. The existing image validation accepts JPEG, PNG, WebP and GIF. Uploads are signed by the backend; no unsigned upload preset is needed.

The backend uses public delivery for covers, avatars, profile banners and board item photos, and authenticated delivery for private chat images. Do not make the Cloudinary private folder public.

---

## 6. Admin account and seed data

The production database now has the full schema and these base rows:

- `board_categories`: 8 categories.
- One staff admin account: `admin@outscout.app` with `admin_staff=true`.
- The admin password was generated randomly and saved outside the repository-visible commit in `tmp/prod-admin-credentials.txt`.

Read the credentials file locally:

```bash
cat tmp/prod-admin-credentials.txt
```

Log in at `/login`, then open `/admin`. Change the password after first use and delete the local credentials file. Keep `ADMIN_USER_IDS` unset unless you need an additional bootstrap admin UUID.

Do **not** run `pnpm db:seed` on production. That script creates demo users with the shared password `password123`, demo boards and sample chats. It is intended for local and staging only.

If you add a new bootstrap admin later, add its user UUID to `ADMIN_USER_IDS` on Render and redeploy. Staff accounts can also grant admin access from the admin controls.

---

## 7. Web, mobile and Capacitor deployment

### 7.1 Web (`web/`)

Deploy `web/` as a Next.js server, not a static export. It uses App Router server rendering, image optimization, cookies and middleware/security headers.

**Render Web Service** (or an equivalent Node host):

| Field | Value |
|---|---|
| Root Directory | `web` |
| Runtime | Node |
| Build Command | `pnpm install --frozen-lockfile && pnpm build` |
| Start Command | `pnpm start` |
| Health Check Path | `/` |
| Environment | `NODE_ENV=production`, `NEXT_PUBLIC_API_URL=https://<main-api-host>` |

**Vercel**: import the repository, set Root Directory to `web`, framework preset Next.js, Node.js 22 or newer, and add `NEXT_PUBLIC_API_URL=https://<main-api-host>` for Production and Preview. No server secrets belong in the web environment.

`NEXT_PUBLIC_API_URL` is embedded at build time. Rebuild and redeploy after changing the API origin. The origin must be HTTPS so the browser, cookies and Socket.IO work in production. The CSP in `web/next.config.ts` allows API/WebSocket connections to `NEXT_PUBLIC_API_URL` and tiles from `https://tiles.openfreemap.org`.

Set the web host's exact public origin (no trailing slash) as `FRONTEND_URL` on the Main API. Google OAuth's authorized redirect URI is the API callback (`https://<main-api-host>/auth/google/callback`); after login the API redirects to `FRONTEND_URL/auth/callback`, which exists in the Next app. Add the web origin as an authorized JavaScript origin in Google Cloud Console. Set `APP_WEB_URL` to the same origin so email links use it.

GitHub Actions workflow **Build Web** runs typecheck and production build, using the repository secret `NEXT_PUBLIC_API_URL`.

### 7.2 Expo / mobile (`mobile/`)

| Variable | Value |
|---|---|
| `EXPO_PUBLIC_API_URL` | `https://<main-api-host>` |
| `EXPO_PUBLIC_WEB_URL` | `https://<web-origin>` — used by shared board links |
| `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` | Google OAuth Web client ID; native ID tokens use this as their audience and the API verifies it |
| `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` | Google OAuth iOS client ID; the Expo config plugin derives the required reversed URL scheme from it |
| `GOOGLE_MAPS_API_KEY` (build-time) | Google Maps SDK for Android key injected by the Expo config for `react-native-maps`. Use the GitHub secret `GOOGLE_MAPS_API_KEY` (or `EXPO_PUBLIC_GOOGLE_MAPS_API_KEY` locally). Do not expose Places API keys. |

Mobile Google sign-in uses Android Credential Manager and the iOS Google Sign-In SDK. It does not open the browser on native builds. The Android OAuth client is registered in Google Cloud using package `com.outscout.app` and each signing certificate SHA-1; its client ID is not passed to the app. The web client ID is needed on both platforms; the iOS client ID is needed for iOS builds and provides the reversed URL scheme during prebuild. `EXPO_PUBLIC_*` values are embedded at bundle time, so changes require a new native build. `mobile/.env.example` lists local defaults; production values come from GitHub Actions repository secrets.

**GitHub Actions workflows:**

| Workflow | Purpose | Required repository secrets |
|---|---|---|
| `build-web.yml` | Typecheck and build `web/` on push to `main` or manual run | `NEXT_PUBLIC_API_URL` |
| `build-android.yml` | Debug/release APK (`com.outscout.app`); choose `build_type` and `version_code` | `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_WEB_URL`, `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`, `GOOGLE_MAPS_API_KEY`; add the four `ANDROID_*` signing secrets when `build_type=release` |
| `build-android-production.yml` | Signed Play Store AAB on `v*` tag or manual run with `version_code` | `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_WEB_URL`, `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`, `GOOGLE_MAPS_API_KEY`, `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD` |
| `build-ios.yml` | iOS simulator archive on macOS runner | `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_WEB_URL`, `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`, `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` |
| `build-capacitor.yml` | Capacitor demo APK | `CAPACITOR_SERVER_URL` (optional; unset shows address launcher) |

Android signing details, keystore handling and the upload certificate SHA-1 are in [DEPLOYMENT.md](DEPLOYMENT.md). Register the Android OAuth client for package `com.outscout.app` with both the upload certificate SHA-1 and, when Play App Signing is used, the Play signing certificate SHA-1. Register the iOS OAuth client for the iOS bundle identifier and set `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` for iOS builds. Production Google OAuth also needs the Web client ID and secret on the Main API.

Mobile runtime acceptance (camera, keyboard, gestures, notifications, sign-in on a device) belongs to the project owner. Agents do not start emulators or connect devices.

### 7.3 Capacitor demo (`capacitor/`)

The demo wraps the deployed Next.js web app in an Android WebView and uses package `app.outcasts.demo`, separate from Expo's `com.outscout.app`.

```bash
cd capacitor
pnpm install --frozen-lockfile
CAPACITOR_SERVER_URL=https://<web-origin> pnpm sync
cd android
./gradlew assembleDebug
```

Or run **Build Capacitor Demo** in GitHub Actions with repository secret `CAPACITOR_SERVER_URL`. The WebView accepts only an HTTPS origin. Without the secret, the bundled launcher asks for the server address on the device. External links and Google sign-in open in the system browser. See [capacitor/README.md](../capacitor/README.md).

### 7.4 External services and optional integrations

| Service | Required? | Deployment setup |
|---|---|---|
| Neon PostgreSQL | Yes | Main API `DATABASE_URL` and Places API `PLACES_DATABASE_URL` (separate databases recommended). Run both migration commands before serving traffic. Enable point-in-time restore and keep a backup before large migrations. |
| Upstash Redis | Yes | Create a Redis database and put its REST URL/token in `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`. Postgres remains authoritative if Redis is lost. |
| Cloudinary | Recommended | Set `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` and optional `CLOUDINARY_FOLDER`. Public uploads use it first. |
| Cloudflare R2 | Optional / catalog import | Needed for the catalog publishing CLI (`R2_*` variables in `places-api/.env.example`). Optional private `CHAT_R2_*` values are used for retained private chat images when present; Cloudinary is the fallback. |
| Resend | For email links | Verify the sender domain (SPF and DKIM in DNS), set `RESEND_API_KEY`, `MAIL_FROM`, optional `MAIL_REPLY_TO`, and `APP_WEB_URL`. Confirm password reset and invitation mail arrive in test inboxes. |
| Google OAuth | For Google sign-in | Web client ID/secret and `GOOGLE_CALLBACK_URL` on the Main API; Web/Android/iOS client IDs in the Expo build; authorized origins/redirect URIs in Google Cloud Console. |
| Google Places API (New) | Optional, enabled by gates | Server-only `GOOGLE_PLACES_NEW_*` gates, key, internal key and caps on the Places API. Mobile Home/Search merge provider results and photo proxy responses after local queries; provider details resolve before saving a board snapshot. Keep the gates off until terms, display/attribution, retention and caps are approved. |
| Google Maps SDK for Android | For Expo Android maps | `GOOGLE_MAPS_API_KEY` repository secret for Android workflows (or `EXPO_PUBLIC_GOOGLE_MAPS_API_KEY` locally). Used by `react-native-maps` for the Scoutboard map with teardrop pins and list fallback. |
| OpenFreeMap / MapLibre | Built-in for web | No key. Allow HTTPS access to `https://tiles.openfreemap.org` from web clients; keep provider attribution visible. |
| Wikipedia GeoSearch (free) | Optional fallback | No key. Places API calls `en.wikipedia.org/w/api.php` with `pilicense=free` and `WIKIMEDIA_USER_AGENT` when a published catalog place has no stored photo. Allow outbound HTTPS to `en.wikipedia.org` and `*.wikimedia.org`; keep attribution and license links visible. Bounded process cache (500 entries; 24 h hits, 10 min misses). |
| OSRM routing | Optional | Set `ROUTING_API_URL` for driving and optionally `ROUTING_WALKING_API_URL` / `ROUTING_CYCLING_API_URL` on the Main API. Unset modes show schematic connections. |
| Open-Meteo-compatible weather | Optional | Set `WEATHER_API_URL` and optional `WEATHER_API_KEY` on the Main API. Local development uses Open-Meteo directly; use a licensed or self-hosted endpoint for release. |
| Expo Push / FCM | Optional | Set `EXPO_ACCESS_TOKEN` only when Expo Push Security is enabled. For direct FCM tokens set `FCM_SERVICE_ACCOUNT_JSON`, or `FCM_PROJECT_ID` + `FCM_CLIENT_EMAIL` + `FCM_PRIVATE_KEY`. The mobile build must include the `outscout-updates` Android channel and notification permissions. |
| Web Push | Not implemented | No deployment variable or subscription endpoint exists. |

---

## 8. Full Render checklist

### Places API

- [ ] Root directory is `places-api`.
- [ ] Docker runtime builds `places-api/Dockerfile`.
- [ ] `PLACES_DATABASE_URL` points to the catalog database.
- [ ] Pre-deploy `node dist/migrate.js` passes.
- [ ] `/health` returns `{"status":"ok"}`.
- [ ] `/ready` returns `{"status":"ready"}`.
- [ ] `PLACES_API_INTERNAL_KEY` matches the Main API value.
- [ ] `WIKIMEDIA_USER_AGENT` is set and outbound HTTPS to `en.wikipedia.org` and `*.wikimedia.org` is allowed for the Wikipedia photo fallback.

### Main API

- [ ] Root directory is `backend`.
- [ ] Build command is `pnpm install --frozen-lockfile && pnpm build`.
- [ ] Start command is `pnpm start:prod`.
- [ ] Pre-deploy `pnpm db:migrate` passes.
- [ ] `/health` returns `Hello World!`.
- [ ] `/docs` opens.
- [ ] `DATABASE_URL` points to the Main API database with all migrations applied.
- [ ] `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` are valid.
- [ ] `FRONTEND_URL` is the exact web origin.
- [ ] Google OAuth callback URL matches Google Cloud Console exactly.
- [ ] `PLACES_API_URL` points to the Places API HTTPS origin.


- [ ] `PLACES_API_INTERNAL_KEY` matches between the Main API and Places API.
- [ ] `PLACES_NEARBY_PROVIDER` is unset.
- [ ] Catalog migrations `0003` and `0004` are applied for provider usage accounting.
- [ ] Provider diagnostic route shows request counts.





### Cloudinary and uploads

- [ ] All three Cloudinary values are set together.
- [ ] Public image upload returns a Cloudinary HTTPS URL and renders after reload.
- [ ] Private chat media uses R2 when configured and Cloudinary when R2 is absent or fails; existing private images are readable through the authenticated route.
- [ ] Chat media URL is not public. New chat image sends remain disabled and return 410.
- [ ] Upload directory uses a persistent disk if Cloudinary is disabled.

### Web, mobile and other services

- [ ] Web build succeeds with the production `NEXT_PUBLIC_API_URL`.
- [ ] `FRONTEND_URL` and `APP_WEB_URL` equal the deployed web origin.
- [ ] Google OAuth callback and web origin are registered in Google Cloud Console.
- [ ] GitHub Actions secrets are set for web, Android, iOS and Capacitor workflows, including `GOOGLE_MAPS_API_KEY` for Android.
- [ ] Android OAuth client uses package `com.outscout.app` and the upload plus Play signing SHA-1 values.
- [ ] Expo and Capacitor builds embed the final API/web origins; owner device acceptance is scheduled.
- [ ] Resend domain is verified and test emails arrive.
- [ ] `PLACES_DATABASE_URL` and `DATABASE_URL` point to separate migrated databases.
- [ ] Optional weather, OSRM, push and provider settings are set or intentionally left unset.

---

## 9. Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `/auth/login` or `/auth/refresh` returns `Failed query ... users` | Main database is behind the migration journal, or Render is still using a different `DATABASE_URL` than `backend/.env` | Run `NODE_ENV=production pnpm db:migrate`; verify 35 migrations and the `users` columns. Then copy the exact `DATABASE_URL` from `backend/.env` into Render → Main API → Environment and redeploy. Render does not read `backend/.env`. |
| `relation "..." does not exist` | Missing table or catalog migration | Apply migrations to the correct database; check `DATABASE_URL` vs `PLACES_DATABASE_URL` |
| API crashes on boot with `UPSTASH_REDIS_REST_URL` missing | Required Redis variable is absent | Add both Upstash REST variables |
| Browser shows CORS error | `FRONTEND_URL` does not match web origin exactly | Set exact `https://` origin without trailing slash; redeploy |
| Google login redirects with `redirect_uri_mismatch` | Callback URL differs | Match `GOOGLE_CALLBACK_URL` and Google Console redirect URI exactly |
| Places API `/ready` returns 503 | Catalog DB unreachable or migrations missing | Check `PLACES_DATABASE_URL`; run `node dist/migrate.js` |
| Upload returns 503 | Cloudinary credentials invalid or file storage failed | Check Cloudinary values and logs; fallback requires complete R2 or Cloudinary config |
| Uploaded file disappears after deploy | Render local disk is ephemeral | Enable Cloudinary or attach a persistent disk and set `UPLOAD_DIR` |
| WebSocket updates disconnect | Service is asleep or multiple instances with local state | Use a paid always-on instance; keep Socket.IO on one Main API service |
| Mobile login fails after deploy | Old API URL baked into the app bundle | Set `EXPO_PUBLIC_API_URL` and rebuild the app |
| Web calls localhost API after deploy | `NEXT_PUBLIC_API_URL` missing at build time | Set it on the web host and rebuild |
| Web home returns a React Server Components error (including minified React #441) | The production Server Component could not reach the API during rendering, commonly because `NEXT_PUBLIC_API_URL` was absent and the build embedded localhost, or because the API was temporarily unavailable | Set `NEXT_PUBLIC_API_URL=https://outscout-api-server.onrender.com` in Vercel project build environment and redeploy. Current source has a production API-origin fallback and renders a recoverable unavailable state if Explore fails; the Vercel deployment must include that source revision. |
| `/favicon.ico` returns 404 | No favicon was available at the Next.js app icon path in the deployed revision | Keep `web/app/favicon.ico` tracked and redeploy the web app. Verify `GET https://<web-origin>/favicon.ico` returns 200 with an icon content type. |
| Web shows CSP/connection error to API or maps | API origin is not HTTPS or does not match `NEXT_PUBLIC_API_URL`, or tiles host is blocked | Use an HTTPS API origin and rebuild; keep `https://tiles.openfreemap.org` reachable |
| Google login returns to the wrong web domain | `FRONTEND_URL` does not match the web origin | Set the exact HTTPS web origin, redeploy, and update Google authorized origins |
| Invitation/reset email not delivered | Resend domain not verified or sender invalid | Verify DNS records, check `MAIL_FROM`, inspect Render logs and Resend dashboard |
| Catalog import publish fails | R2 variables missing/invalid or public URL not reachable | Configure all `R2_*` values and verify the bucket public base URL; Cloudinary is not used by this CLI |
| Catalog place has no Wikipedia fallback photo | Missing `WIKIMEDIA_USER_AGENT`, blocked outbound HTTPS, no similar article title within 10 km or upstream timeout | Set a descriptive user agent, allow `en.wikipedia.org`/`*.wikimedia.org` HTTPS, and verify the place coordinates/title. Fallback is best-effort and never blocks the catalog response. |

---

## 10. Rollback and safety

- Keep additive migrations applied. Do not drop columns or tables to roll back a binary.
- Deploy the previous commit from Render if a release fails.
- Keep Neon point-in-time restore or a fresh backup before large schema changes.
- Rotate the seeded admin password after handoff.
