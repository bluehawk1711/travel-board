# Places provider research

> **Current state (2026-12-21):** TomTom and OpenTripMap were removed. Google Places API (New) is the only remote paid provider in the Places API service; OpenStreetMap remains the legacy Main API fallback. Catalog and paid-provider caching is disabled; the only Places process cache is the bounded free Wikipedia GeoSearch photo fallback. Android maps use Google Maps through `react-native-maps`; web maps use MapLibre.

Verified against provider documentation through 2026-12-21. Account-specific terms, pricing and feature entitlements must be rechecked before activation.

## Current architecture

`places-api/` is a Fastify service backed by its own PostgreSQL catalog. It serves local catalog search, autocomplete, discover, nearby, details, photos and geography. `CatalogCache` is a pass-through, so catalog reads execute against PostgreSQL on every request. The only Places process cache is the free Wikipedia GeoSearch photo fallback in `places-api/src/wikipedia.ts`: at most 500 entries, 24-hour hit TTL, 10-minute miss TTL and in-flight request deduplication. The NestJS API proxies catalog and provider routes; clients never receive provider keys. The curated catalog is the first V1 discovery source.

## Provider decisions

| Provider | V1 role | Activation / current state |
|---|---|---|
| Curated local catalog | Default search, discovery, photos and location data | Existing implementation; retain attribution/provenance. Published places without stored photos can receive one free Wikipedia GeoSearch thumbnail server-side. |
| Google Places API (New) | Primary remote paid provider behind the dedicated Places API; OpenStreetMap remains the legacy fallback | Server-only adapter covers Autocomplete, Text Search, Nearby, Details and place photos. Mobile discovery/search merge provider results and photos. Catalog/provider cache is disabled; `no-store` responses. Operator gates, terms, retention/display approval and caps remain required before paid production use. |
| Wikipedia GeoSearch (free) | Server-side fallback when a published catalog place has no stored photo | Fixed `https://en.wikipedia.org/w/api.php`; no key or billing account. Enabled by default with `WIKIMEDIA_USER_AGENT` and outbound HTTPS; attribution and license links are shown. |
| TomTom Places Search v3 / OpenTripMap | Removed 2026-12-21 | No code, routes, configuration or tests remain; keys and gates are no longer required. |

## Google Places API (New)

The adapter uses `POST /v1/places:autocomplete`, `POST /v1/places:searchText`, `POST /v1/places:searchNearby`, `GET /v1/places/{id}` and place photo media through the provider photo proxy. Autocomplete uses a UUID token scoped to the authenticated user and server key; repeat Autocomplete requests reuse the token, and the selected Details request sends the same token to terminate the session. The client generates a new UUID for its next search journey. Text/Nearby requests do not reuse autocomplete tokens. The service normalizes only requested fields and does not retain or cache provider responses.

Field masks are explicit and contain no wildcard. Search/Nearby request basic identity, address, location and type fields; Autocomplete asks only for prediction ID, text, structured text and types. Text/Nearby are bounded at 20 results, Nearby at five included types, and location radius at 50 km. Photo names are requested only where the product flow needs them; photo media is proxied server-side. Review current [data fields and SKU tiers](https://developers.google.com/maps/documentation/places/web-service/data-fields) and account pricing before changing masks or caps. [Text Search](https://developers.google.com/maps/documentation/places/web-service/reference/rest/v1/places/searchText), [Nearby Search](https://developers.google.com/maps/documentation/places/web-service/reference/rest/v1/places/searchNearby), [Autocomplete](https://developers.google.com/maps/documentation/places/web-service/place-autocomplete), [Place Details](https://developers.google.com/maps/documentation/places/web-service/place-details).

Mobile Home and Search now query the first-party catalog first, merge Google Suggest results after a local text-search zero-result query, and use Discover for empty browse. Provider results are transient and attributed; selection resolves Details before saving the user's board snapshot. Provider photos use the server photo proxy. A 2026-12-21 live smoke returned Google suggest, two pages of 20 unique discover results, nearby and details; official demo keys exclude place photos, so live photo media remains unverified.

Published Google policy requires Google Maps when Google results are displayed on a map and requires Google Maps attribution; broad storage/cache of Google Maps Content is prohibited except specific exceptions (for example Place IDs and temporary coordinate retention for applicable services). Android now uses Google Maps; web uses MapLibre and must keep Google attribution where Google results appear. Account/EEA terms, permitted display/retention, attribution UI and billing controls still require operator review. The former attestation environment flags are no longer read by runtime configuration. [Attribution, maps and storage policy](https://developers.google.com/maps/documentation/places/web-service/policies?hl=en), [Maps terms](https://cloud.google.com/maps-platform/terms/maps-service-terms).

Pricing reviewed 2026-12-07: billed Text/Nearby/Details use the highest SKU required by each requested field, and Autocomplete sessions terminated by a Pro-or-higher Details call can be charged at a higher SKU. Account billing controls and caps are the source of truth; public price lists are references only. [India price list](https://developers.google.com/maps/billing-and-pricing/pricing-india?hl=en), [session pricing](https://developers.google.com/maps/documentation/places/web-service/session-pricing?hl=en), [global price list](https://developers.google.com/maps/billing-and-pricing/pricing).

## Wikipedia GeoSearch photo fallback

The free English Wikipedia GeoSearch API fills missing catalog photos without an API key. The server calls:

```text
GET https://en.wikipedia.org/w/api.php
  ?action=query
  &generator=geosearch
  &ggscoord=<latitude>|<longitude>
  &ggsradius=10000
  &ggslimit=20
  &prop=coordinates|pageimages
  &piprop=thumbnail|name
  &pithumbsize=800
  &pilimit=20
  &pilicense=free
  &format=json
  &formatversion=2
```

It identifies itself with `WIKIMEDIA_USER_AGENT` (or `WIKIPEDIA_USER_AGENT`), accepts only HTTPS thumbnails on `upload.wikimedia.org`, `*.wikimedia.org` or `*.wikipedia.org`, scores normalised page titles against the place name, prefers the closest qualifying article and rejects weak matches. A hit is cached 24 hours and a miss 10 minutes in a 500-entry process cache with in-flight deduplication. Wikimedia failures never fail catalog requests.

When `primaryImageUrl` or `place_images` rows are missing, catalog `detail` returns the thumbnail as `primaryImageUrl`, and `photos` returns one synthetic photo with `id: wikipedia:<pageid>`, `attribution: Wikipedia · <article>`, the article URL as `sourceUrl`, a free-license notice and `primary: true`. The app shows the Wikipedia credit with source and license links. Images are hotlinked and not copied into R2 or the catalog database. [MediaWiki API: Geosearch](https://www.mediawiki.org/wiki/API:Geosearch) · [Wikimedia Commons licensing](https://commons.wikimedia.org/wiki/Commons:Licensing)

## Removed providers (historical)

TomTom Places Search v3 and OpenTripMap were removed on 2026-12-21. Earlier research and verification notes in this file described TomTom Suggest/Discover/Details, session tokens, pricing and a 2026-12-18 staging/proxy mismatch; none of those settings or routes are current. Deployments should remove TomTom/OpenTripMap keys and gates. Google Places API (New) and the keyless OpenStreetMap legacy fallback replace them.

## Application request caps

Google uses four application cap overrides: `GOOGLE_PLACES_NEW_DAILY_REQUEST_CAP`, `GOOGLE_PLACES_NEW_MONTHLY_REQUEST_CAP`, `GOOGLE_PLACES_NEW_USER_DAILY_REQUEST_CAP` and `GOOGLE_PLACES_NEW_USER_MONTHLY_REQUEST_CAP`. Zero or unset values use safe defaults (500 daily, 15,000 monthly, 100 user-daily, 3,000 user-monthly) rather than disabling the service. Values are bounded by PostgreSQL's signed integer maximum. The database reserves attempted provider operations in one transaction before every upstream call, so provider failures consume the request budget. Per-user scopes are SHA-256 hashed and old monthly user counters are pruned at the next UTC month. The authenticated `GET /internal/usage/providers` returns a 12-month aggregate by operation without per-user counters or cost estimates. A quota-accounting failure blocks the upstream call. Request counts are not a monetary ledger; operator billing limits remain required.

Provider routing uses `PLACES_SUGGEST_PROVIDER`, `PLACES_DISCOVER_PROVIDER` and `PLACES_NEARBY_PROVIDER`; only `google` is accepted, and `PLACES_DISCOVERY_PROVIDER` is accepted as an alias. Clients call provider-neutral Nest routes and cannot choose a commercial provider. A missing key, disabled gate or exhausted cap fails closed; there is no automatic switch between paid providers. Provider cache policy denies every cache layer for Google and unknown provider IDs, and gateways send `no-store`. Provider content never enters Redis or the catalog cache.

## Normalization and identity

- Keep an internal Outscout place reference separate from a board-place instance ID.
- Preserve provider name and provider ID as provenance; do not equate IDs across providers.
- Keep original user-authored notes, ordering, schedule, canvas positions and expenses independent of commercial place fields.
- Resolve provider-owned details at request time unless the governing terms permit a specific persisted field.
- Carry attribution through details and photo presentation. Missing provider values stay absent.

## Live verification required

Google account terms/region, permitted display and storage paths, attribution UI, pricing and billing controls remain operator-reviewed items. The live production results below verify the exercised search/detail routes. They do not verify photo delivery, native maps, every provider field, or hosted Wikipedia fallback.

## Production verification - 2026-12-21

Local source `10ae9ed` and `prod/main` merge `e033c00` have identical tracked trees. Requests targeted the deployed Main API (`https://outscout-api-server.onrender.com`) and Places API (`https://outscout-places-api.onrender.com`). Provider requests were bounded and used temporary sessions; full provider content was not retained.

| Check | Observed result |
|---|---|
| Main root, Places health and readiness | HTTP 200 |
| Direct Places Suggest / Details / Discover / Nearby | HTTP 200; suggestions and coordinate-bearing results returned |
| Main API registration, login and authenticated profile | HTTP 201, 201 and 200 with a temporary test account |
| Main API Suggest / Details / Discover / Nearby | HTTP 201; all four responses `no-store` |
| Main API Discover pagination | Two pages of three results; six distinct provider IDs with coordinates |
| Missing authentication | HTTP 401 at both service and application entry points |
| Invalid coordinate pair / invalid photo name | HTTP 400 before a provider call |
| Provider usage accounting | Google count 15 to 24, matching nine gateway operations by operation type |
| Catalog list, search, featured, cities and categories | HTTP 200 with zero items |
| Temporary account cleanup | Deleted through the API; subsequent authenticated read rejected with 401 |

Observed Main API provider request times were 641 ms for Suggest, 1,109 ms for Details, 731/687 ms for the two Discover pages, and 518 ms for Nearby. These are individual end-to-end observations from the developer workstation, not p50/p95 measurements or a load benchmark.

Production Google results returned no `photoName`, so a valid live photo proxy request could not be made. A separate direct Google request using the local configured key also returned no raw photos; no production-key entitlement conclusion is inferred. Wikipedia's live fallback returned a matching 800 x 600 Wikimedia thumbnail in 877 ms when called from the current local source. That fallback is wired to catalog details/photos only; the empty production catalog prevents hosted fallback verification, and Google results do not receive Wikipedia enrichment.

Configuration accepts `Google` because route values are trimmed and lowercased. A cap of `0` selects built-in request limits rather than unlimited usage. The dedicated service reads `GOOGLE_PLACES_NEW_API_KEY`, not the legacy `GOOGLE_PLACES_API_KEY`. Startup uses the enabled flag, the New API key and the shared internal key; the former terms/display/retention/billing boolean flags are no longer runtime gates.
