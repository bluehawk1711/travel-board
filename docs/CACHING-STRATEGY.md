# Places and application caching strategy

Reviewed 2026-12-07. Provider-specific agreements override these defaults.

## Existing behavior

- Places API: one bounded, size-aware in-memory LRU (defaults to 64 MiB and 4,096 entries) with per-operation TTLs and request coalescing. Search/autocomplete, detail/photo, and geography results currently use separate TTL classes.
- Main API: Nest cache manager with bounded Keyv in-memory L1 and Upstash REST L2. This is shared infrastructure; do not duplicate its cache for the same resource.
- PostgreSQL is the durable source for application and catalog data. Redis must not be authoritative for boards, permissions, budgets, itineraries or saved data.

## Policy

1. Local curated catalog records may use the bounded L1 and, if deployment measurements justify it, a TTL-bounded regional Redis L2. Version the key namespace by environment, provider, operation, schema/data version and normalized query. Include filters, location, language and pagination whenever they affect results.
2. Commercial provider responses bypass shared and persistent caches until the applicable account terms explicitly allow a specific cache layer, fields and duration. Unknown policy means no cache. Do not promote data between cache layers in a way that extends its original expiry.
3. TomTom and Google Places responses bypass the Places API LRU, Upstash Redis and persistent database. Both authenticated gateways return `Cache-Control: no-store`. Provider session tokens are derived from the client UUID, authenticated Outscout user and server key; users cannot share sessions. The clients are not wired to these routes, so no query cache or offline persistence is introduced for commercial results. Keep this policy until a specific account agreement and data-field policy explicitly permits another cache layer and duration.
   The optional operation router does not change this policy: it selects only from trusted server configuration, never falls back after provider or quota errors, and resolves Details using the original provider reference.
   `places-api/src/providers/cache-policy.ts` encodes this rule for Google and TomTom. Unknown IDs receive the immutable no-cache policy, and Places provider registration rejects any policy that allows memory, Redis, persistence, client/shared storage, stale responses or a nonzero TTL until an approved cache implementation exists. The curated local catalog remains on its separate LRU path.
4. Google Place IDs are exempt from the published general caching restriction, and applicable services may temporarily cache coordinates for up to 30 consecutive days. The current adapter does not persist either. Any future persistence must be field-specific, purpose-bound, purged before retention expires, and reviewed against the actual billing account terms and EEA rules. This exception does not authorize caching display names, addresses, categories, photos or full provider responses.
5. Use short negative caching only for authoritative local misses. Add TTL jitter to larger shared cache populations and invalidate through versioned namespaces or targeted purge.
6. Keep in-process single-flight for eligible identical lookups. Add a Redis lock only if multiple Places instances and measured stampedes warrant its command and latency cost.

## Upstash usage

Measure commands, payload size, latency and hit rates before tuning. Pipelines reduce network round trips; they do not make constituent Redis commands free. Prefer native multi-key commands such as `MGET` when semantically appropriate. Avoid global replication unless regional reads justify replication writes and eventual consistency. [Pricing](https://upstash.com/pricing/redis), [REST API](https://upstash.com/docs/redis/features/restapi), [global databases](https://upstash.com/docs/redis/features/globaldatabase), [pipeline and MGET explanation](https://upstash.com/kb/redis-pipeline-vs-mget).

## Paid-provider protection

TomTom and Google remain disabled until an operator configures credentials, confirms account terms, configures provider-console billing limits, and sets four positive application caps: provider daily, provider monthly, per-user daily and per-user monthly. Google additionally requires retention and display-policy attestations. These flags are operator attestations, not automated verification or a measured monetary ceiling.

Each request reserves the provider-wide and SHA-256 user-scope counters in one PostgreSQL transaction before calling the provider. The shared provider row serializes reservations across Places API instances. If either cap is exhausted, the transaction rolls back both counters and the upstream call is skipped. Usage is counted by provider and operation (`suggest`, `discover`, `nearby`, `details`); these are request counts, not billed-cost estimates. Per-user counters are removed after the UTC month rolls over. Provider aggregates are retained by month for operational accounting. If migrations `0003` or `0004` are absent or Postgres fails, the paid call fails closed. Nest throttles and bounded timeouts complement these caps and provider-console quotas. If usage accounting is unavailable, serve eligible local data and refuse paid upstream calls instead of failing open.

## Required telemetry

Collect per-provider/operation counts, L1/L2 hits, policy bypasses, coalesced requests, cache bytes, Redis command estimates, latency percentiles, errors, quota blocks, fallback and circuit-breaker events. The authenticated Places-only `GET /internal/usage/providers` reports aggregate monthly totals and operation counts; it omits user-scope rows and expressly does not report cost. Never log API keys, auth/session tokens, exact user location unnecessarily or raw restricted provider payloads. Monetary values are estimates unless reconciled against provider billing data.
