# Places catalog and data pipeline

The dedicated catalog runs independently under `places-api/`. Existing Google and OSM IDs keep their meaning. Catalog place IDs remain stable on repeated imports. Persist place ID, name, description, coordinates, category and image reference on board items and avoid fetching details just to open a saved board.

The separate database currently owns countries, regions, cities, categories, places and place images. Import run receipts are local JSON files. The schema captures active/featured/publication state, deterministic slug scope, WGS84 coordinates, sources, aliases, parent references, display order and timezone-aware timestamps. Search uses PostgreSQL trigram indexes. Bounding boxes and a radius-limited geographic query work without a PostGIS dependency. Database readiness checks connectivity and expected tables. Add richer spatial indexes when production query plans warrant it.

Catalog read caching is disabled: `CatalogCache` is a pass-through, so every catalog read executes against PostgreSQL and out-of-process publishes are visible immediately. Admin write hooks still call cache invalidation for compatibility. The only Places API process cache is the free Wikipedia GeoSearch photo fallback (`places-api/src/wikipedia.ts`): up to 500 entries, 24-hour hit TTL, 10-minute miss TTL and in-flight deduplication. Restart the service to clear it.

## Wikipedia fallback photos

When a published place has no stored `primaryImageUrl` or `place_images` rows, the Places API calls the free English Wikipedia GeoSearch API (`en.wikipedia.org/w/api.php`; `action=query`, `generator=geosearch`, `ggscoord`, `ggsradius=10000`, `ggslimit=20`, `prop=coordinates|pageimages`, `piprop=thumbnail|name`, `pithumbsize=800`, `pilimit=20`, `pilicense=free`, `format=json`, `formatversion=2`). It identifies itself with `WIKIMEDIA_USER_AGENT` (or `WIKIPEDIA_USER_AGENT`), accepts only HTTPS Wikimedia/Wikipedia thumbnail hosts, matches page titles to the place name, and prefers the closest qualifying article.

`GET /places/:id` returns the chosen thumbnail as `primaryImageUrl` when the catalog has no cover. `GET /places/:id/photos` returns one synthetic photo with `id: wikipedia:<pageid>`, `attribution: Wikipedia · <article>`, the article URL as `sourceUrl`, `licenseId: Free license`, `licenseUrl` to Wikipedia copyright information, `primary: true`, and the returned dimensions. The original catalog database is not modified and images are not copied into R2. Failures never fail the catalog response. The client displays `Wikipedia · <article>` plus Source and license links.

## Imports

1. Curate approximately 50 Wikidata IDs with Indian regional diversity and a small international set. Check country/region/city, category and intended attraction before review.
2. Read Wikidata for names, coordinates and the associated Commons image. Resolve each Commons file's standard attribution and license metadata, record its source URL, creator and license, and accept only explicitly supported terms.
3. Verify the image depicts the attraction. Restrict downloads to approved provider hosts including redirect targets. Throttle with a contact-bearing user agent, validate size and decoded image type, resize to 800–1200 px and target about 100–200 KB WebP.
4. Upload to R2 with a deterministic key and cache headers. Verify the resulting object and public read, then transactionally upsert the place and photo metadata. The publish CLI requires R2 (`R2_ENDPOINT`, `R2_BUCKET`, `R2_PUBLIC_BASE_URL`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`); Cloudinary is runtime app storage and does not replace R2 for catalog publication. Preserve third-party legal notices, license links and required modified-image statements. Use observed coordinates and an intentional labeled fallback or another curated place when photography fails.
5. Record successes, failed stages and retries in the import run. Resume without duplicate places or objects. Export a verification count and tenable failure log. Keep the development board/demo seed independent of production imports.

Use the controlled CLI for resumable import runs. Staff can inspect and update the provenance of existing photos and select a primary image. A rerun preserves the selected primary image and saved attribution for the same stored photo. Newly imported photos are available to choose as primary. Actual image review and provider credentials are needed before recording successful photo imports. Browser-based import operations are pending.

## Run locally or in staging

1. From `places-api/`, install the locked dependencies and configure the service from `.env.example`. Run `pnpm build` and `pnpm db:migrate` against the separate development or staging database.
2. Set `WIKIMEDIA_USER_AGENT` to identify the project and provide an operator contact. It also identifies the runtime Wikipedia photo fallback. Run `pnpm import:places prepare`. The command resumes valid prior receipts and writes `tmp/places-import/index.html` with the reviewed candidates.
3. Check the image and location. Put one `QID SHA256` from the review page on each line of `tmp/places-import/approvals.txt`. Configure scoped R2 credentials and the public bucket origin, then run `pnpm import:places publish`. The command verifies bytes at their public URLs before committing. Check `publish-report.json` and restart the catalog service.
4. Start the API with `pnpm start`, confirm `/ready`, and set the main API's `PLACES_API_URL` to the catalog origin. Client requests remain on the main API.

The 2026-12-02 run prepared and reviewed **50 real places and 50 optimized Commons photos**. All 50 loaded into an isolated QA catalog. Persistent publication totals remain **0** for both rows and R2 objects until the target database and bucket are configured. The current provider options remain in [MAP_AND_PLACES_PROVIDERS.md](MAP_AND_PLACES_PROVIDERS.md).

On 2026-12-04 the loopback PostgreSQL catalog served all 50 places and valid WebP bytes for all 50 primary photos. A warm Fastify process ran 50 sequential injected autocomplete requests per sample for `Amber`, without HTTP network latency. Cached requests measured 0.24 ms p50 and 0.74 ms p95. Clearing the process cache before each request gave 6.37 ms p50 and 9.80 ms p95. These cached numbers are historical: catalog caching was disabled on 2026-12-21, so every current catalog read executes the database path. Hosted measurements and R2 publication remain release checks.
