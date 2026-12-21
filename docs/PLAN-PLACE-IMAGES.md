# Plan — Place images on the mobile home feed

> Status: **implemented 2026-12-21** (Phases 0–5 and amendments A2/A3; A1 declined by
> the owner — see below). Verification and Render redeploy pending.
> Origin: review of places-api + backend after the home feed rendered places with no
> images. Amended by the owner to also cache Google photos, show the Google Maps
> credit, and fix the Wikimedia user agent.

## Diagnosis (verified against live services)

1. **Google returns no photos.**
   - `POST /internal/provider-route/discover` (prod places-api) → 5 items, every one
     `photoName: null`, `imageUrl: null` (Taj Mahal, Hawa Mahal, Amber Palace,
     Gateway of India, City Palace).
   - Direct `places:searchText` with `GOOGLE_PLACES_NEW_API_KEY` and the field mask in
     `places-api/src/providers/google.ts` (`…,places.photos,nextPageToken`) → Google
     omits `photos` entirely.
   - Docs: `photos` on Text Search is the **Text Search Pro** SKU; known reports show
     it working with a minimal mask. Phase 0 settles this.
2. **The catalog leg contributes nothing.** `GET /places/catalog?limit=6` on prod →
   `{"items":[]}`; `places` and `place_images` are **0 rows** in the prod places DB.
3. **No fallback on feed paths.** `Catalog.list()` returns `primary_image_url` raw; the
   Wikipedia GeoSearch fallback (`places-api/src/wikipedia.ts`, wired in `main.ts`) is
   only applied in `Catalog.detail()` and `Catalog.photos()`.
4. **UI:** `place-photo-card.tsx` renders only a placeholder icon when `image` is null.

## Decisions (owner)

- Home feed: **Google Places only** — drop the local-catalog merge. Catalog routes stay
  for search, place detail, destinations and boards.
- Images: **Google photo first, Wikipedia fallback** for anything Google doesn't return.
- Attribution: return fields **and** show the Google Maps credit on cards.
- Caching: **cache Google photo bytes** — external calls are money (AGENTS §6).
- Ship the runtime fallback **and** a one-off backfill script.

## Phases

### Phase 0 — settle why Google omits photos (2 calls, no code)
- Re-run `searchText` with a minimal mask (`places.id,places.displayName,places.photos`)
  and a Place Details call (`places/{id}` + `photos`).
- Minimal mask works → fix `SEARCH_PLACE_FIELDS` in `places-api/src/providers/google.ts`
  and redeploy (prod Render build predates today's commit `10ae9ed`).
- Nothing works → Wikipedia is the primary image source.

**Result (2026-12-21):** neither call returned `photos` — a minimal
`places.id,places.displayName,places.photos` Text Search and a Place Details call with
`id,displayName,photos` both came back photo-less. Wikipedia is therefore the primary
image source for this deployment; Google photo entitlements (billing/SKU for Places API
(New)) still need review in the GCP console.

### Phase 1 — Wikipedia fallback for provider results (places-api)
- `providers/contracts.ts`: add `imageUrl?`, `imageAttribution?`, `imageSourceUrl?` to
  `NormalizedProviderPlace`. Backend passes JSON through untouched and mobile already
  reads `place.imageUrl` (`mobile/src/lib/api.ts`), so no backend/mobile change needed.
- Helper wrapping `WikipediaGeoSearch`: items with **no `photoName` and a valid
  `location`** get a thumbnail. Concurrency ≤5, per-item `try/catch` (Wikipedia down
  must never fail the feed), existing 24 h hit/miss cache.
- Wire into `providers/router.ts` (`discover`, `nearby`, `details`); skip `suggest`
  (no coordinates). Google-first: only called when Google returned no `photoName`.

### Phase 2 — same fallback for `Catalog.list()`
- Resolve null `primaryImageUrl` rows (cap ~8/request), then **write-through** to
  `places.primary_image_url` so each place costs one Wikipedia call ever. Widen
  `Catalog`'s `Pick<CatalogDatabase, "select">` to include `update`.
- Extend `test/catalog.test.ts` (template: existing "fills missing catalog photos…").

### Phase 3 — Home feed = Google only (mobile)
- `mobile/src/app/(tabs)/index.tsx`: delete the `getCatalogPlaces` leg of
  `Promise.allSettled`; keep `discoverCatalogPlaces` + existing `pageToken` paging.
- Search screen unchanged.

### Phase 4 — Backfill script
- `places-api/scripts/backfill-images.ts` reusing `scripts/wikimedia.ts` (license-checked
  Commons → R2 → `place_images` + `primary_image_url`): `primary_image_url IS NULL`
  filter, `maxlag` rate-limited, resumable, `--dry-run` / `--limit`, npm script
  `backfill:images`. **No-op while the catalog table is empty** — maintenance tool.

### Phase 5 — Verification
- `places-api`: `pnpm test` · `backend`: `pnpm lint && pnpm build && pnpm test` ·
  mobile: `expo lint` / tsc.
- Local chain boot → home renders Google places with images; `resolveDevelopmentPhoto`
  must pass `upload.wikimedia.org` URLs through untouched; detail sheet still opens.
- Redeploy both Render services.

## Amendments (owner)

- **A1 — Cache Google photos.** ~~Server-side cache of photo bytes + a cacheable
  `Cache-Control` on `GET /places/catalog/provider-photo`.~~ **Declined by the owner**
  after the conflict was surfaced: `places-api/src/providers/cache-policy.ts` fails
  closed on any provider cache and five docs record Google responses as never cached
  (Google's "broad storage/cache of Google Maps Content is prohibited" policy). Kept
  `no-store`, no policy change. Revisit only if/when Google photos actually return.
- **A2 — Show the Google Maps credit.** Cards/place UI display the provider
  `attribution` (Google Maps) and Wikipedia credit where an image came from Wikipedia.
- **A3 — Wikimedia user agent.** `WIKIMEDIA_USER_AGENT` is empty in `places-api/.env`
  (and `scripts/wikimedia.ts` falls back to `""`). Set a real contact UA and give the
  code a sane default.

## Risks / notes

- `places-api/.env` still has stale `PLACES_SUGGEST_PROVIDER=tomtom` /
  `PLACES_DISCOVER_PROVIDER=tomtom`; code silently falls back to `google`. Set to
  `google` or remove.
- Home without catalog depends entirely on Google + network; provider failure shows the
  existing Retry state.
- Wikipedia hotlinking (`upload.wikimedia.org`) is fine at this volume with a proper UA.
