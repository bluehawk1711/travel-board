# Render deployment guide — Main API and Places API

This guide deploys both backend services on Render:

| Service | Repository root | Runtime | Public URL example | Health check |
|---|---|---|---|---|
| Main API (`backend`) | `backend` | Node | `https://outscout-api.onrender.com` | `/health` |
| Places API (`places-api`) | `places-api` | Docker | `https://outscout-places-api.onrender.com` | `/ready` |

The web app and Expo app talk only to the Main API. The Main API proxies catalog and provider requests to the Places API. TomTom keys and database credentials stay on the server.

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
7. **TomTom** — https://my.tomtom.com or https://developer.tomtom.com
   - API key with access to **Places Search API** on **TomTom Orbis Maps**: Suggest, Discover and Details.
   - Set a hard spending limit in the TomTom account before enabling the adapter.
8. **Cloudflare R2** (optional) — only for private chat images.
   - If R2 is absent or fails, configured Cloudinary storage is used.
9. **Open-Meteo-compatible weather endpoint** (optional).
   - Local development uses Open-Meteo. Use a licensed or self-hosted endpoint for release.
10. **OSRM routing endpoint** (optional) — for real driving, walking and cycling routes.

---

## 2. Deploy order

Deploy in this order:

1. Create the two Neon databases.
2. Apply the Places API schema and deploy the Places API service.
3. Apply the Main API schema and deploy the Main API service.
4. Configure the Main API with the final Places API URL.
5. Configure the web and mobile clients with the final Main API URL.
6. Enable TomTom only after the Places API is healthy.
7. Verify migrations, health checks, admin login and image uploads.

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

Use a direct Neon connection string for migrations when Neon provides one. The current catalog migrations are `0000` through `0004`; `0003` and `0004` are required before TomTom/Google provider usage accounting can work.

### 3.3 Places API environment variables

Add these in **Environment → Environment Variables**.

| Variable | Required | Example / notes |
|---|---|---|
| `PLACES_DATABASE_URL` | Yes | `postgresql://user:password@host/neondb?sslmode=require` — the **separate** Neon database for the catalog |
| `PLACES_CACHE_MB` | No | `64` (valid range `1`–`128`) |
| `PLACES_API_INTERNAL_KEY` | Yes for TomTom and admin | Long random secret, same value on Main API and Places API |
| `PLACES_SUGGEST_PROVIDER` | Optional | `tomtom` only after all TomTom gates are enabled |
| `PLACES_DISCOVER_PROVIDER` | Optional | `tomtom` only after all TomTom gates are enabled |
| `PLACES_NEARBY_PROVIDER` | No | Leave unset. TomTom has no Nearby operation. Only `google` is accepted here. |
| `TOMTOM_ENABLED` | TomTom | `true` |
| `TOMTOM_API_KEY` | TomTom | API key from TomTom |
| `TOMTOM_MONTHLY_REQUEST_CAP` | TomTom | Positive integer, for example `15000` |
| `TOMTOM_DAILY_REQUEST_CAP` | TomTom | Positive integer, for example `500` |
| `TOMTOM_USER_MONTHLY_REQUEST_CAP` | TomTom | Positive integer, for example `3000` |
| `TOMTOM_USER_DAILY_REQUEST_CAP` | TomTom | Positive integer, for example `100` |
| `TOMTOM_TERMS_VERIFIED` | TomTom | Literal `true` — operator attestation |
| `TOMTOM_BILLING_LIMIT_CONFIGURED` | TomTom | Literal `true` — operator attestation |
| `GOOGLE_PLACES_NEW_ENABLED` | No | Leave `false`/unset unless using Google Places API (New) |
| `GOOGLE_PLACES_NEW_API_KEY` | No | Server-only key for Google Places API (New) |
| `GOOGLE_PLACES_NEW_MONTHLY_REQUEST_CAP` | No | Positive integer if Google is enabled |
| `GOOGLE_PLACES_NEW_DAILY_REQUEST_CAP` | No | Positive integer if Google is enabled |
| `GOOGLE_PLACES_NEW_USER_MONTHLY_REQUEST_CAP` | No | Positive integer if Google is enabled |
| `GOOGLE_PLACES_NEW_USER_DAILY_REQUEST_CAP` | No | Positive integer if Google is enabled |
| `GOOGLE_PLACES_NEW_TERMS_VERIFIED` | No | Literal `true` if Google is enabled |
| `GOOGLE_PLACES_NEW_RETENTION_VERIFIED` | No | Literal `true` if Google is enabled |
| `GOOGLE_PLACES_NEW_DISPLAY_VERIFIED` | No | Literal `true` if Google is enabled |
| `GOOGLE_PLACES_NEW_BILLING_LIMIT_CONFIGURED` | No | Literal `true` if Google is enabled |
| `WIKIMEDIA_USER_AGENT` | Import CLI only | Identifies your project and contact, for example `OutscoutCatalog/1.0 (ops@example.com)` |
| `R2_ENDPOINT` | Import CLI only | Cloudflare R2 S3 endpoint |
| `R2_BUCKET` | Import CLI only | Public catalog image bucket |
| `R2_PUBLIC_BASE_URL` | Import CLI only | Public HTTPS base URL for catalog images |
| `R2_ACCESS_KEY_ID` | Import CLI only | Scoped R2 key |
| `R2_SECRET_ACCESS_KEY` | Import CLI only | Scoped R2 secret |

Do **not** set `PORT` manually. Render assigns it.

### 3.4 TomTom activation gates

The Places API starts TomTom only when **all** of these are true:

1. `TOMTOM_ENABLED=true`
2. `TOMTOM_TERMS_VERIFIED=true`
3. `TOMTOM_BILLING_LIMIT_CONFIGURED=true`
4. `PLACES_API_INTERNAL_KEY` is non-empty
5. `TOMTOM_API_KEY` is non-empty
6. All four request caps are positive integers:
   - `TOMTOM_MONTHLY_REQUEST_CAP`
   - `TOMTOM_DAILY_REQUEST_CAP`
   - `TOMTOM_USER_MONTHLY_REQUEST_CAP`
   - `TOMTOM_USER_DAILY_REQUEST_CAP`
7. Places migrations `0003` and `0004` are applied.

If you set `PLACES_SUGGEST_PROVIDER=tomtom` or `PLACES_DISCOVER_PROVIDER=tomtom` while any gate is false, the service fails to start with a clear error. Set the route variables only after the gates are complete.

The database counter enforces the configured request caps across all service instances. The `*_VERIFIED` and `*_BILLING_LIMIT_CONFIGURED` values are operator attestations. They do not create a spend limit in TomTom. Set a real limit in the TomTom dashboard.

### 3.5 TomTom key setup

1. Sign in at https://my.tomtom.com or https://developer.tomtom.com.
2. Open **API & SDK Keys** in your project.
3. Create or copy an API key.
4. Make sure the project has access to **TomTom Orbis Maps → Places Search API** (Suggest, Discover, Details).
5. In the TomTom billing/plan page, set a hard monthly spend limit.
6. Paste the key into `TOMTOM_API_KEY` in Render. Do not put it in web, mobile or `NEXT_PUBLIC_*` variables.

The adapter calls:

- `POST /maps/orbis/places/suggest` for type-ahead suggestions.
- `POST /maps/orbis/places/discover` for full search.
- `GET /maps/orbis/places/details/{type}/{id}` for place details.

It sends `TomTom-Api-Key`, `TomTom-Api-Version: 3` and `Session-Id` headers. TomTom has no Nearby operation in this adapter. Nearby requests remain on the local catalog or on Google if separately enabled.

TomTom publishes operation-specific free allowances. As checked on 2026-12-16, the listed free monthly amounts were 10K Suggest, 5K Discover and 5K Details on Orbis Maps. Confirm current quotas in your account before setting caps. Because Outscout enforces one shared monthly counter across operations, start with a conservative total such as `15000`, and set lower daily and per-user caps for testing.

### 3.6 Optional Places catalog import

The catalog starts empty after migrations. To publish real places and photos, follow [PLACES_DATA_PIPELINE.md](PLACES_DATA_PIPELINE.md) on a machine with the import variables configured:

```bash
cd places-api
pnpm install --frozen-lockfile
pnpm build
pnpm import:places prepare
# Review tmp/places-import/index.html and write approvals.txt
pnpm import:places publish
```

Use a separate shell environment for the import CLI. Do not put Wikimedia or R2 secrets in client environments. After a publish, restart the Places API to clear its process cache.

### 3.7 Verify Places API

```bash
curl https://<places-api-host>/health
# {"status":"ok"}

curl https://<places-api-host>/ready
# {"status":"ready"} — 503 means the catalog database is not ready
```

Check TomTom usage diagnostics with the shared internal key:

```bash
curl -H "Authorization: Bearer $PLACES_API_INTERNAL_KEY" \
  https://<places-api-host>/internal/usage/providers
```

The response shows monthly and daily request counts by operation. It does not include monetary cost.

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

A successful response includes `"provider":"tomtom"` and TomTom attribution. If the service returns 503, check the key, gates, route variables and provider usage limits.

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

Set `NODE_ENV=production` in the service environment so Drizzle Kit ignores any local override file. The migration command applies every migration in `backend/drizzle/` through `0034`.

Alternatively, apply migrations from your machine with the production URL in `backend/.env`:

```bash
cd backend
pnpm install --frozen-lockfile
NODE_ENV=production pnpm db:migrate
```

The production database was updated on 2026-12-16 with all 35 migrations and 40 public tables. If `/auth/login` or `/auth/refresh` returns a query error, check migration count first.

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
| `PLACES_API_INTERNAL_KEY` | Same strong random key as the Places API |

`FRONTEND_URL` controls both OAuth redirects and CORS. CORS allows only this exact origin. If the web app uses a different origin, set this value to that origin.

#### Recommended for production

| Variable | Example / notes |
|---|---|
| `PLACES_API_TIMEOUT_MS` | `5000` (default is `1500` ms) |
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
| `PLACES_PROVIDER` | Legacy `/places/*` provider. Default `osm`. Use `google` only with a server-side `GOOGLE_PLACES_API_KEY`. |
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
7. Upload a cover, avatar or place image from the app. The returned URL must start with `https://res.cloudinary.com/<cloud-name>/`.
8. Send a chat image in a conversation. The app must show the image through the authenticated backend route, not a public Cloudinary URL.

Cloudinary handles uploads up to the existing 5 MB image limit. The existing image validation accepts JPEG, PNG, WebP and GIF. Uploads are signed by the backend; no unsigned upload preset is needed.

The backend uses public delivery for covers, avatars, profile banners and board item photos, and authenticated delivery for private chat images. Do not make the Cloudinary chat folder public.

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

## 7. Web and mobile client variables

### Web (`web/.env.local` or host environment)

| Variable | Value |
|---|---|
| `NEXT_PUBLIC_API_URL` | `https://<main-api-host>` |

Set the web host's public origin as `FRONTEND_URL` on the Main API and add `https://<web-origin>/auth/callback` if your Google OAuth client uses a web callback flow.

### Expo / mobile (`mobile/.env` or build-time environment)

| Variable | Value |
|---|---|
| `EXPO_PUBLIC_API_URL` | `https://<main-api-host>` |
| `EXPO_PUBLIC_WEB_URL` | `https://<web-origin>` |
| `EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID` | Google OAuth Android client ID, if Google sign-in is used on Android |
| `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` | Google OAuth iOS client ID, if Google sign-in is used on iOS |

Expo variables are embedded at bundle time. Rebuild the app after changing them.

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

### TomTom

- [ ] Key exists in TomTom and includes Places Search API.
- [ ] TomTom billing/spend limit is set.
- [ ] All four request caps are positive.
- [ ] `TOMTOM_ENABLED=true`.
- [ ] `TOMTOM_TERMS_VERIFIED=true`.
- [ ] `TOMTOM_BILLING_LIMIT_CONFIGURED=true`.
- [ ] `PLACES_SUGGEST_PROVIDER=tomtom`.
- [ ] `PLACES_DISCOVER_PROVIDER=tomtom`.
- [ ] `PLACES_NEARBY_PROVIDER` is unset.
- [ ] Provider diagnostic route shows request counts.

### Cloudinary and uploads

- [ ] All three Cloudinary values are set.
- [ ] Public image upload returns a Cloudinary HTTPS URL.
- [ ] Chat image upload works with R2 disabled and is readable by a conversation member.
- [ ] Chat image URL is not public.
- [ ] Upload directory uses a persistent disk if Cloudinary is disabled.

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
| TomTom requests return 503 | Key invalid, account lacks Places Search, quota reached or network timeout | Check TomTom key, plan, usage route and Render logs |
| Places API crashes with `requires the selected provider to be enabled` | A provider route is set before its gates are enabled | Enable every provider gate or remove the route variable |
| Upload returns 503 | Cloudinary credentials invalid or file storage failed | Check Cloudinary values and logs; fallback requires complete R2 or Cloudinary config |
| Uploaded file disappears after deploy | Render local disk is ephemeral | Enable Cloudinary or attach a persistent disk and set `UPLOAD_DIR` |
| WebSocket updates disconnect | Service is asleep or multiple instances with local state | Use a paid always-on instance; keep Socket.IO on one Main API service |
| Mobile login fails after deploy | Old API URL baked into the app bundle | Set `EXPO_PUBLIC_API_URL` and rebuild the app |

---

## 10. Rollback and safety

- Keep additive migrations applied. Do not drop columns or tables to roll back a binary.
- Deploy the previous commit from Render if a release fails.
- Keep Neon point-in-time restore or a fresh backup before large schema changes.
- Rotate the seeded admin password after handoff.
- Keep `PLACES_API_INTERNAL_KEY`, TomTom key, database URLs, JWT secrets, Cloudinary secret and R2 keys out of logs and Git.
