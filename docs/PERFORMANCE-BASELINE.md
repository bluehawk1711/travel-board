# Performance baseline

Last evidence review was 2026-12-21. Local fixtures and exports give a baseline for repeatable checks. The 2026-12-21 update adds no new performance measurements; it records the current caching policy and the Wikipedia fallback cache bounds.

## Existing recorded measurements

`docs/PROGRESS.md` records a Places API benchmark using 50 curated records and 50 sequential requests against PGlite, a warmed route and no network. The cached row is historical: catalog read caching was disabled on 2026-12-21, so current catalog reads execute the database each time. The only Places process cache is the bounded free Wikipedia GeoSearch fallback (500 entries; 24-hour hits, 10-minute misses):

| Operation | p50 | p95 | Environment |
|---|---:|---:|---|
| Cached autocomplete | 0.22 ms | 0.83 ms | Local PGlite development fixture |
| Uncached autocomplete | 7.75 ms | 10.40 ms | Local PGlite development fixture |

The Places figures measure server-side processing in a local fixture. Deployed PostgreSQL, end-to-end mobile requests and commercial providers still need separate measurements.

On December 12, 30 sequential requests per path measured warm catalog search for `Amber` with a ten-result limit against the running local services. Each sample includes HTTP and JSON parsing over loopback after one warm-up request.

| Path | p50 | p95 |
|---|---|---|
| Dedicated Places API | 2.82 ms | 6.54 ms |
| Main API catalog proxy | 281.40 ms | 301.52 ms |
| Main API health | 283.25 ms | 311.07 ms |

The main API samples have similar latency even though health does not call Places. Trace work shared by both routes, including rate limiting, before optimizing the catalog proxy. This sample does not isolate middleware costs.

The production Android JavaScript export from `pnpm exec expo export --platform android` emitted 8,002,302 bytes of Hermes bytecode (7.63 MiB) on 2026-12-12. This excludes assets and native libraries. No comparable pre-change export was recorded.

The December 14 export after the Select and discovery fixes emitted 8,008,450 bytes of Hermes bytecode, an increase of 6,148 bytes over that earlier export. Runtime memory, rendering performance and startup remain owner-run acceptance measurements.

## Not yet measured for this release

Cold/warm mobile startup, home feed, board overview/editor, Scoutboard map/list interactions, place detail tabs, Wikipedia fallback latency, canvas FPS, chat opening/large history, end-to-end p50/p95/p99, Redis commands/latency, release memory, and query plans on deployed PostgreSQL.

## Measurement protocol

- Capture release or production-like builds on representative hardware; agent device testing remains prohibited by repository policy and owner device acceptance is pending.
- Record request counts, cold/warm state, image sizes, environment and sample count with each result.
- Profile before tuning; preserve the existing canvas architecture. Optimize list subscriptions, image dimensions, payload projections and query plans only when evidence identifies a bottleneck.
- Repeat the same workload after each optimization and report actual values and limitations.
