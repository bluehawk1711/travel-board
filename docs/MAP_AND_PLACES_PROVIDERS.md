# Maps & Places — Provider Strategy

Two independent switches, because tiles and place data are different products:

| Concern | Env var | Where | Values |
|---|---|---|---|
| Place search / details / photos | `PLACES_PROVIDER` | API (`backend/.env`) | `google` (default) · `osm` |
| Map tiles | `EXPO_PUBLIC_MAP_PROVIDER` | Mobile (`mobile/.env`) | `google` (default) · `osm` |

You can run Google place data on OSM tiles, or the reverse. Nothing in the clients
changes: the API contract (`GET /places/search`, `/places/details`, `/places/photo`) is
provider-neutral.

---

## 1. Backend architecture

```
PlacesController  (public, throttled 30/min)
        │
PlacesService     cache-aside 24h + bounded photo LRU + provider selection
        │
  PlacesProvider  (interface)
   ├── GooglePlacesProvider   places.googleapis.com (New Places API)
   └── OsmPlacesProvider      nominatim.openstreetmap.org (search + lookup)
```

- Types live in `backend/src/places/places.types.ts`; the interface in
  `providers/places-provider.interface.ts`.
- Provider selection happens in the `PlacesService` constructor. Unknown values log a
  warning and fall back to Google — a typo must not take the API down.
- Cache keys embed the provider name (`places:text:osm:…`, `places:details:google:…`),
  so switching providers never serves the other one's cached rows.

### Google

- Search: `places:searchText` with a field mask; optional `locationBias` circle.
- Details: `places/{id}` with the details field mask (rating, price level, hours,
  photos, reviews, summary, website, maps URI).
- Photos: proxied and streamed by the API so the key never reaches a client.
- Billed per call → 24 h cache is mandatory.

### OpenStreetMap (Nominatim)

- Search: `/search?format=jsonv2&addressdetails=1&limit=10`, optional `viewbox` +
  `bounded=1` around the map centre to mimic `locationBias`.
- Details: `/lookup?osm_ids=N123…&format=jsonv2&extratags=1&namedetails=1`.
- Place ids are namespaced: `osm:N123` (node), `osm:W456` (way), `osm:R789`
  (relation). `details()` parses that namespace; anything else → 400.
- No ratings, no photo service, no price level → those fields are `null` / `[]` and the
  UI degrades gracefully (no photo strip, no price chip).
- Usage policy: identifying `User-Agent` (and optional `OSM_CONTACT_EMAIL`),
  ≤ 1 request/second. The 24 h cache absorbs almost all of it; keep traffic light and
  attribute the data.

---

## 2. Env reference

```bash
# backend/.env
PLACES_PROVIDER=google          # or osm
GOOGLE_PLACES_API_KEY=...       # required when PLACES_PROVIDER=google
OSM_CONTACT_EMAIL=...           # optional, appended to the Nominatim UA

# mobile/.env
EXPO_PUBLIC_MAP_PROVIDER=google # or osm
GOOGLE_MAPS_ANDROID_KEY=...     # required for Google tiles on Android
```

`GOOGLE_MAPS_ANDROID_KEY` is injected by `mobile/app.config.ts`; without it the native
Google SDK has no tiles, which is exactly when `osm` is the right choice.

---

## 3. Mobile map layer

- `mobile/src/lib/map-config.ts` — resolves `MAP_PROVIDER`, tile URL, attribution,
  and the `mapType` per platform.
- `mobile/src/components/map-tiles.tsx` — `<MapTiles />` (an `UrlTile` layer, no-op for
  Google), `mapType`, and `<MapAttribution />` (ODbL requires the credit).
- Used by `components/place-map.tsx` (Explore) and `app/board/[id]/map.tsx`.
- OSM rendering uses the native map canvas with raster tiles: Android switches to
  `mapType="none"` so only OSM tiles paint; iOS keeps the base map underneath the
  opaque tiles.

Roadmap: vector styles via MapLibre would remove the Google SDK for the OSM path, but
that is a new native dependency and is deliberately not part of this switch.

---

## 4. Rules

1. API keys are server-side only; the mobile/web clients never see the Places key.
2. Every billed call is cached (24 h) and proxied.
3. Provider-specific ids are namespaced (`osm:…`) or validated (Google regex); never
   pass a client id straight into an upstream URL.
4. Attribution: show `© OpenStreetMap contributors` whenever OSM tiles are visible.
5. Adding a provider = implement `PlacesProvider`, add a value to the switch, add
   tests. Controllers, DTOs, caching and clients stay untouched.
