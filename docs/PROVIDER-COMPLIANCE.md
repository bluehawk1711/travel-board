# Places provider compliance register

Reviewed 2026-12-07. This is an engineering control record, not a substitute for the current provider contract or legal review.

| Source | Current handling | Activation gate |
|---|---|---|
| Curated local/open-data catalog | Retain source URL, creator/license attribution, review status and image provenance. Existing managed images must retain their license evidence. | Continue under each source’s license and import approval process. |
| TomTom Places Search | Adapter requests explicit search/detail fields, returns normalized results with provider reference and TomTom attribution, bypasses all caches, and reserves shared daily/monthly and per-user daily/monthly request caps in PostgreSQL. Web and mobile board pickers can save attributed TomTom results as temporary provider references; catalog persistence is not changed. | Runtime activation requires only `TOMTOM_ENABLED=true` and `TOMTOM_API_KEY`; application request caps use defaults and may be overridden. Operators remain responsible for the applicable provider contract, attribution, retention and account billing settings; those responsibilities are not runtime flags. |
| Google Places API (New) | Server-only Autocomplete, Text Search, Nearby Search and Details adapter is implemented behind the Nest proxy. It uses explicit field masks, returns a restricted normalized response with Google Maps attribution, sets `no-store`, and reserves shared daily/monthly and per-user daily/monthly request caps in PostgreSQL. No client screen consumes these results and board save is not wired. | Disabled until the account's terms, retention policy, MapLibre/display compatibility, attribution UX, EEA terms and provider-console billing limit have been reviewed. All Google policy gates and four positive request caps are required. |

Google’s published policies permit caching Place IDs, state a 30-consecutive-day limit for latitude/longitude from applicable services, and require map-displayed Places results to appear on a Google Map. When Places content is shown without a Google Map, Google Maps attribution is still required; third-party and photo/review attributions must also be preserved. These are not blanket permissions for other fields or providers. Review the current [Places policies](https://developers.google.com/maps/documentation/places/web-service/policies?hl=en) and [Maps Service Specific Terms](https://cloud.google.com/maps-platform/terms/maps-service-terms) before any Google activation. EEA billing addresses may have different terms. The current adapter does not persist provider fields; the Place ID exception is not approval to persist full board place snapshots.

Controls required for every provider:

- Keep provider credentials server-side and choose providers only through trusted configuration/admin controls.
- Keep provenance and attribution attached to every displayed field/photo. Do not fabricate facts or remove required photo credits.
- Apply explicit per-operation cache policy; unknown/expired policies deny caching. Ensure memory, Redis, HTTP, client and offline caches all follow the same retention ceiling.
- Do not copy commercial photos into Outscout storage or use restricted content to build a competing permanent dataset.
- Ensure public boards and exports include only shareable fields and permitted provider content.
- Add targeted purge of each applicable cache layer when a policy changes or data must expire.

The provider-neutral route is disabled unless a server-side per-operation provider value is set and that adapter passes its existing credential, terms, retention/display, billing and four request-cap gates. It does not add fallback calls or persist provider results. This avoids changing session identity mid-autocomplete and avoids turning quota exhaustion into an unbounded second-provider charge. The Places API cache-policy registry defaults unknown providers to no-cache and rejects registration of cache-enabled providers until an approved cache implementation exists. Current commercial results remain `no-store` through both Places and Nest layers. Migration `0004_parallel_synch` adds daily and operation counters, hashed per-user counters, and a month index for counter expiry; apply it only through the normal Places database migration process.

No commercial-provider live request or legal/account contract verification is claimed by this repository implementation.
