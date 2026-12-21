# Places and application caching strategy

Updated 2026-12-21. Provider-specific agreements override these defaults. Reviewed for the Wikipedia GeoSearch photo fallback and the Scoutboard map/place-detail updates.

## Current behavior

- Places API catalog and paid-provider caching is disabled. `CatalogCache` executes every loader and does not store results. `PLACES_CACHE_MB` is no longer used.
- The only Places API process cache is the free Wikipedia GeoSearch photo fallback (`places-api/src/wikipedia.ts`): up to 500 entries, 24-hour hit TTL, 10-minute miss TTL and in-flight request deduplication. It stores only the selected free thumbnail metadata, never Google responses.
- That same cache now also fills provider results Google returned without a photo (`imageUrl`/`imageAttribution`/`imageSourceUrl`) and catalog list reads, which write resolved URLs back to `places.primary_image_url`. This adds no cache layer: Google responses stay `no-store` and `cache-policy.ts` still fails closed on any provider cache. Caching Google photo bytes was proposed on 2026-12-21 and deliberately declined by the owner to keep the documented no-cache policy intact (Google currently returns no photos at all).
- Main API legacy places search, details and photo routes do not use a server-side cache. Provider routes return `Cache-Control: no-store`; photo routes also return `no-store`.
- Google Places API (New) is the primary provider. OpenStreetMap remains the legacy fallback. TomTom and OpenTripMap were removed.
- Main API application cache infrastructure (bounded Keyv L1 and Upstash L2) remains for non-places resources such as board data and weather forecasts. Postgres remains authoritative.

## Policy

1. Do not cache paid provider responses. Authenticated provider gateways return `Cache-Control: no-store`, and Places API result caching must stay disabled unless a reviewed policy explicitly allows it. The bounded free Wikipedia fallback cache is separate and does not hold provider data.
2. Provider session tokens are derived from the client UUID, authenticated Outscout user and server key, so users cannot share sessions.
3. The provider router selects only Google from trusted server configuration and never falls back to another commercial provider after a quota or provider error.
4. `places-api/src/providers/cache-policy.ts` keeps Google on the immutable no-cache policy. Unknown IDs also receive the no-cache policy.
5. Google Place IDs may be temporarily cached for at most 30 consecutive days under Google's terms. The current code does not persist them. Any future persistence must be field-specific, purpose-bound, purged before retention expires and reviewed against the actual account terms and EEA rules.
6. If a future cache is approved, include filters, location, language, pagination, environment, provider, operation and data version in the key, use bounded TTLs, and invalidate with versioned namespaces or targeted purge.

## Paid-provider protection

Google remains disabled until `GOOGLE_PLACES_NEW_ENABLED=true`, a server-side `GOOGLE_PLACES_NEW_API_KEY`, and the shared `PLACES_API_INTERNAL_KEY` are configured. Request caps default to 15,000 monthly and 500 daily overall, plus 3,000 monthly and 100 daily per user. Set the four `GOOGLE_PLACES_NEW_*_REQUEST_CAP` variables to override them. Zero values use the defaults.

Each request reserves provider-wide and SHA-256 user-scope counters in one PostgreSQL transaction before calling Google. If either cap is exhausted, both counters roll back and the upstream call is skipped. Usage is counted by operation (`suggest`, `discover`, `nearby`, `details`). Per-user counters expire after the UTC month; provider totals are retained by month. If migrations `0003` or `0004` are absent or Postgres fails, the paid call fails closed. The authenticated `GET /internal/usage/providers` endpoint reports aggregate monthly totals and operation counts without user rows or cost estimates.

## Required telemetry

Collect per-provider/operation counts, latency percentiles, errors, quota blocks and provider failures. Never log API keys, auth/session tokens, exact user location unnecessarily or raw restricted provider payloads. Monetary values are estimates unless reconciled against provider billing data.
