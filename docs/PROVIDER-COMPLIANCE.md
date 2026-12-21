# Places provider compliance register

> **Current state (2026-12-21):** TomTom and OpenTripMap were removed. Google Places API (New) is the only remote paid provider in the Places API service; OpenStreetMap remains the legacy Main API fallback. Catalog and paid-provider caching is disabled; the only Places process cache is the bounded free Wikipedia GeoSearch photo fallback. Android maps use Google Maps through `react-native-maps`; web maps use MapLibre.


Reviewed 2026-12-07. This is an engineering control record, not a substitute for the current provider contract or legal review.

| Source | Current handling | Activation gate |
|---|---|---|
| Curated local/open-data catalog | Retain source URL, creator/license attribution, review status and image provenance. Existing managed images must retain their license evidence. | Continue under each source’s license and import approval process. |
| TomTom Places Search | Removed 2026-12-21. No TomTom adapter, routes, configuration or keys remain. | Not applicable. |
| Google Places API (New) | Primary remote paid provider behind the dedicated Places API. The server-only adapter uses explicit field masks, returns a restricted normalized response with Google Maps attribution, and sends `no-store`; catalog and provider caching is disabled. Mobile discovery and search merge these results and provider photos, and OpenStreetMap remains the legacy fallback. | Keep the API key server-side, preserve attribution, and verify account terms, retention, display and billing limits before enabling paid usage. |
| Wikipedia GeoSearch photo fallback | Server-side Places API fallback for published catalog places without stored photos. Uses fixed `https://en.wikipedia.org/w/api.php` with `generator=geosearch`, `pilicense=free`, `pithumbsize=800`, title-to-article matching within 10 km, HTTPS Wikimedia/Wikipedia thumbnail allowlist, `WIKIMEDIA_USER_AGENT` and a bounded cache (500 entries; 24 h hits, 10 min misses). Returns one hotlinked thumbnail with article URL and `Wikipedia · <title>` attribution; images are not copied into R2 or the catalog database. | Keep the API free and server-side; preserve article and Wikipedia copyright links; review Wikimedia policy changes. No API key or billing account is required. |

Google’s published policies permit caching Place IDs, state a 30-consecutive-day limit for latitude/longitude from applicable services, and require map-displayed Places results to appear on a Google Map. When Places content is shown without a Google Map, Google Maps attribution is still required; third-party and photo/review attributions must also be preserved. These are not blanket permissions for other fields or providers. Review the current [Places policies](https://developers.google.com/maps/documentation/places/web-service/policies?hl=en) and [Maps Service Specific Terms](https://cloud.google.com/maps-platform/terms/maps-service-terms) before any Google activation. EEA billing addresses may have different terms. The current adapter does not persist provider fields; the Place ID exception is not approval to persist full board place snapshots.

Controls required for every provider:

- Keep provider credentials server-side and choose providers only through trusted configuration/admin controls.
- Keep provenance and attribution attached to every displayed field/photo. Do not fabricate facts or remove required photo credits.
- Apply explicit per-operation cache policy; unknown/expired policies deny caching. Ensure memory, Redis, HTTP, client and offline caches all follow the same retention ceiling.
- Do not copy commercial photos into Outscout storage or use restricted content to build a competing permanent dataset. Wikipedia fallback thumbnails are hotlinked from Wikimedia, filtered with `pilicense=free`, and shown with article attribution and license links rather than stored as catalog photos.
- Ensure public boards and exports include only shareable fields and permitted provider content.
- Add targeted purge of each applicable cache layer when a policy changes or data must expire.

The provider-neutral route is disabled unless a server-side per-operation provider value is set and that adapter passes its existing credential, terms, retention/display, billing and four request-cap gates. It does not add fallback calls or persist provider results. This avoids changing session identity mid-autocomplete and avoids turning quota exhaustion into an unbounded second-provider charge. The Places API cache-policy registry defaults unknown providers to no-cache and rejects registration of cache-enabled providers until an approved cache implementation exists. Current commercial results remain `no-store` through both Places and Nest layers. Migration `0004_parallel_synch` adds daily and operation counters, hashed per-user counters, and a month index for counter expiry; apply it only through the normal Places database migration process.

No commercial-provider live request or legal/account contract verification is claimed by this repository implementation.
