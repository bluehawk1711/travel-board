# Release progress

## 2026-12-14 — Discovery layouts and Select menus

- Changed the shared AppSelect from expanding inline to an anchored native modal menu. Options scroll within safe-area and keyboard bounds. Outside taps, accessibility escape and Android back close the menu and return focus to its field. Long selected values stay on one line.
- Added the Home single-card/grid control beside the inspiration filter. The same query, category and save actions serve both layouts. Home and Search photo cards share a smooth fade behind their text. The seasonal banner pagination keeps its active icon in the center while artwork and motion follow the selected banner.
- Remaining release work includes further granular permission capabilities, commercial-provider client integration after account/terms gates, staging migrations, measured production performance and owner-run browser/device acceptance. The lightweight board overview and per-board push mute are implemented in source; current evidence and acceptance gates remain in the status document.
- Verification passed mobile TypeScript, Android bundle export, native dependency/route checks and seven menu-position regression tests. The existing fifteen transport, worklet, notification and PDF checks also passed. Expo lint reported eighteen existing warnings and zero errors. Backend lint/build and all 150 unit plus 40 HTTP tests passed. Visual and native interaction acceptance stays with the owner.

## 2026-12-12 — Android release signing

- Generated an Android upload key for `com.outscout.app` and configured the four signing inputs in repository Actions secrets. A protected local backup and public upload certificate are outside the checkout. Attempt 2 succeeded on published `main` at `9962f88` and uploaded the Android App Bundle. [Production run](https://github.com/bluehawk1711/travel-board/actions/runs/48992306351) · [AAB artifact](https://github.com/bluehawk1711/travel-board/actions/runs/48992306351/artifacts/16626146291)
- The local production workflow checks that the bundle was signed by the configured certificate before upload. A signed fixture passed the check and a mismatched signer failed. Both Android workflows now remove the decoded key from the correct path.

## 2026-12-12 — Native workspace polish and overnight plan times

- Integrated the PanelUI registry into Expo with shared theme/haptic preferences. Creation has a Standard board diagram, explicit location step, local plan clocks, optional cover capture and account-scoped draft recovery. Profile headers, single-choice filters and request states share common components. Loading states render shimmer placeholders with a static reduced-motion option.
- The overview retains cover photography and adds an upcoming-plan countdown. The editor opens with a compact title bar and workspace rail. Visiting-order drag handles persist through the existing order API and leave canvas coordinates intact. Invitations, roles, notes, journal filters and route filters use shared selection fields.
- Applied app migration `0033` to local loopback `outscout_app`. A rolled-back service fixture verified saving and reading overnight start/end times, creating two days, rejecting a reversed same-day time and clearing an end time. The quota schema through `0004` was confirmed on local loopback `outscout_places`.
- Nest lint/build and Drizzle journal verification passed with 150 unit and 40 HTTP tests. Places TypeScript build, journal verification and all 34 tests passed. Running local services returned HTTP 200 for API health, Places readiness and the proxied catalog. OpenAPI exposes both plan-time fields on create and update.
- Next production build, Expo TypeScript, Android export, static native config and Capacitor Doctor for Android passed. Full Expo lint reported 18 warnings and no errors. Expo Android autolinking checks passed with 26 modules, and all 15 transport, notification, PDF and canvas tests passed. Mobile acceptance remains owner-run.

## 2026-12-07 — Google Places API (New) gated adapter

- Added a server-only Google Places API (New) adapter for Autocomplete, Text Search, Nearby Search and Details. Requests use explicit field masks and the New API endpoints; Autocomplete's UUID token is scoped to the signed-in Outscout user and server key, reused within a search flow, and passed to the selected Details call. Responses are normalized, carry `Google Maps` attribution, and bypass cache with `no-store`.
- Added authenticated Nest proxy routes and provider-specific configuration gates for terms, retention, MapLibre/display review, billing-limit setup and monthly request cap. Both Google and TomTom now use the shared atomic PostgreSQL provider-monthly usage table; database failures and cap exhaustion stop paid calls. Google remains disabled, and no UI/board-save integration or live provider call was performed.
- Official docs checked 2026-12-07: [Autocomplete](https://developers.google.com/maps/documentation/places/web-service/place-autocomplete), [Text Search](https://developers.google.com/maps/documentation/places/web-service/reference/rest/v1/places/searchText), [Nearby Search](https://developers.google.com/maps/documentation/places/web-service/reference/rest/v1/places/searchNearby), [Details](https://developers.google.com/maps/documentation/places/web-service/place-details), [session tokens](https://developers.google.com/maps/documentation/places/web-service/place-session-tokens), [session pricing](https://developers.google.com/maps/documentation/places/web-service/session-pricing?hl=en), [field/SKU list](https://developers.google.com/maps/documentation/places/web-service/data-fields), [India price list](https://developers.google.com/maps/billing-and-pricing/pricing-india?hl=en), and [policies](https://developers.google.com/maps/documentation/places/web-service/policies?hl=en). Map display, retention and EEA terms remain operator/legal review items.
- Places API TypeScript build, all 26 tests and Drizzle journal check passed. Backend Nest build and lint passed; backend suites passed with 97 unit and 38 HTTP tests. Migration `0003` remains generated and unapplied; provider credentials and account-specific hard billing caps are not configured. No mobile testing was performed.

## 2026-12-07 — V1 experience metadata and rollout guardrails

- Added board experience type and activity preference fields to the shared contract path, backend validation, and existing web and Expo board creation forms. New boards now default to `ITINERARY`; pre-existing `FREEFORM` boards are unchanged. Drizzle migration `0023` was generated and has not been applied to any database.
- Added the seven V1 planning, provider research, caching, compliance, permission, performance and status documents. Updated the master plan and architecture with local-first provider activation gates and compatibility decisions.
- Provider decision at this checkpoint: local curated catalog remains active; TomTom was still unimplemented and disabled pending account terms, credentials and a hard cap. Google Places New remained deferred for legal/map review. No live commercial requests were made. The following Places adapter entry records the subsequent implementation state.
- Backend build passed; the focused board-service suite passed (32 tests) after adding the Freeform creation guard; targeted ESLint passed. The full backend suite passed immediately before that final focused test (94 unit and 38 HTTP tests). Places API build/tests passed (10 tests), web production build passed, and mobile TypeScript passed. A first web build caught a stale local shared-package link; moving the contract into the existing shared entrypoint fixed it without reinstalling dependencies.
- Migration `0023` was generated but not applied because the active database target was not verified. Existing user changes and Stitch materials were retained. No emulator/device or commercial Places API was used. Remaining feature work and external setup are listed in `docs/V1-IMPLEMENTATION-STATUS.md`.

## 2026-12-07 — TomTom provider adapter and gateway

- Added a server-only TomTom Places Search v3 adapter for Suggest, Discover and Details, with explicit response attributes, normalized references, user-scoped session IDs, and a 1.5-second upstream timeout. The authenticated Nest proxy passes the signed-in user scope to the independent Places API. Web and mobile are not wired to these routes, and commercial results cannot yet be saved to boards.
- Added a PostgreSQL monthly request reservation table and conditional upsert shared across Places API instances. Quota reservation fails closed; an unavailable accounting database prevents the paid request. Activation now requires explicit credentials, a request cap, a terms verification attestation and a provider-console billing-limit attestation. Migration `0003` is generated but has not been applied to the local or hosted catalog database.
- TomTom's current public pricing page lists separate free monthly allowances for Suggest (10,000), Discover (5,000) and Details (5,000). These numbers are only a dated public reference; the key's account plan, entitlements, contract terms and billing cap still require operator verification. No live provider request was made. [TomTom pricing](https://docs.tomtom.com/pricing)
- Mock contract tests cover provider request normalization, user session separation, details type mapping, invalid upstream records, no-store headers, auth, cap denial, Postgres reservation behavior, configuration gates and database failure handling. Places API TypeScript build passed, all 19 Places tests passed, the `0003` Drizzle journal check passed, backend build passed, backend tests passed (96 unit and 38 HTTP), and targeted backend ESLint passed. The migration was not applied. `git diff --check` passed with only Git line-ending notices. No paid provider call, web/mobile search integration or mobile runtime test was performed.

## 2026-12-06 — API recovery, chat polish and discovery imagery

- Matched 107 mobile/shared client methods against 109 backend request variants: no unregistered routes. A two-user HTTP/Socket.IO smoke verified auth and refresh, discovery/profile reads, catalog and photo endpoints, board/day creation, place and canvas persistence, day moves, itinerary and budget writes, invitations, group and direct chat, poll voting, public tunnel access, socket authorization and completed-board copy behavior. The run also exercised a persisted MESSAGE reaction visible to a second user. The API's 100-request/minute limit interrupted cleanup after all feature checks; the remaining disposable test account was subsequently removed through the API.
- Mobile `GET`/`HEAD` requests retry transient 502/503/504 responses twice; mutations are not replayed. `start-dev.ps1` waits for the Places catalog proxy, verifies the API tunnel before Metro and refuses to start a new Expo process against a known-offline origin. The local failures were caused by missing API/Places listeners and startup races, not incorrect route paths.
- Fixed the board canvas's adjacent JSX toolbar buttons, removed lime from trip workspace accents, added animated reaction chips, enlarged persisted chat poll cards and restyled place details around the app's theme, real review and date-specific weather data.
- The local API had zero discovery banners despite having 50 image-backed places. Added `backend/scripts/seed-discovery-banners.cjs` and `pnpm db:seed-banners`; applied it locally and confirmed the ordered winter/desert/coast rows use existing catalog photos and city routes. Search now falls back to relevant image-backed catalog entries when admins have not published banners. The pagination glyph changes with each banner and animates per the reduced-motion preference. Home cards now use full-bleed photography, a location chip, board-save action and open-place control.
- Checks: mobile TypeScript passed; Expo lint passed with 19 pre-existing warnings and no errors; API transport 5/5, worklet 2/2, PDF 4/4; backend 94 unit + 38 HTTP and Places API 10 tests; Places and backend builds passed. Device/emulator acceptance remains with the project owner.

## 2026-12-02 — audit and web-first baseline

- Confirmed the active checkout, inventoried the dirty tree, backed up legacy docs including modified mobile messaging notes, and replaced parallel planning documents with the master plan and supporting contracts. The local byte-verified backup is `tmp/audit-backup/2026-12-02/`. Original tracked content is recoverable from Git.
- Updated ignore rules and acquired all 12 shallow reference repositories. TREK is pinned for behavioral comparison under the owner's current-licensing decision. No reference source was copied.
- Traced board creation, read-only web item rendering, native editor, board roles and real-time paths, auth, chat, discovery, catalog proxy and admin. Current evidence is in [FEATURE_MATRIX.md](FEATURE_MATRIX.md).
- The current pnpm 11 dependency verification attempted a noninteractive reinstall. Baseline commands use the installed tree with `pnpm_config_verify_deps_before_run=false`. Backend lint and build passed. The seven unit suites passed 69 tests. Next production build compiled, typechecked and emitted 20 routes.
- Live service integration, browser workflows, production migrations, Places imports and benchmarks, provider delivery, Android builds and acceptance remain pending.
- Next highest priority is PLC-01, the independently deployable catalog schema, read routes and bounded cache.

## 2026-12-02 — Places service and web discovery

- Added the independent `places-api/` Fastify service, a Drizzle migration for six catalog tables plus pg_trgm, validated discovery routes, health/readiness, and a bounded LRU with in-flight request deduplication. Added a main API read proxy under `/places/catalog` with a fixed configured origin and a shared deadline across retries. Existing Google/OSM endpoints keep their contracts.
- Added a resumable Wikimedia preparation and R2 publishing CLI. A real preparation run obtained 50 Wikidata records and 50 Commons images, compressed and digest-checked the WebPs, and recorded their sources and licenses. Visual review identified four weak crops or subjects and the rerun replaced them with selected Commons files. Local approvals are under `tmp/places-import/`. An isolated catalog loaded all 50 records. Persistent catalog imports and R2 uploads remain at **0** until the catalog database and R2 configuration are supplied.
- Added web `/places`, `/places/[id]` and `/destinations/[slug]`, filtering, search, loading/empty/retry states and photo attribution. Updated the shared product display name to Outcasts. Reused existing shadcn primitives, with no copied reference source.
- The isolated browser smoke used the actual Nest proxy, Fastify catalog and a migrated PGlite database. It verified no horizontal overflow at 360/390/768/1024/1280/1440 px, photo rendering from prepared fixtures, paging, partial search, empty state and clearing filters, city/category selection, directions, photo attribution and city links. Image optimization requests used local test fixtures. Production image delivery remains pending.
- Local server-processing benchmark with 50 rows and 50 sequential injected requests per sample, warmed route and no network: cached autocomplete p50 0.22 ms and p95 0.83 ms. Clearing the cache between uncached requests gave p50 7.75 ms and p95 10.40 ms. These are PGlite development measurements. Benchmark the deployed PostgreSQL service separately.
- Backend lint/build and 97 Jest tests passed after the proxy change, including four new HTTP proxy cases. Places build, script type checking and seven isolated catalog tests passed. Next production build emitted the three catalog routes. Visual review used Chrome, photos from the local import and the current shared palette.

## 2026-12-02 — Web boards, maps and discovery

- Replaced the read-only journey with itinerary and canvas editing in `web/components/board-itinerary.tsx`, `board-item-form.tsx`, `board-canvas-viewer.tsx` and `board-details-form.tsx`. Changes use the existing board endpoints and shared geometry. Additive main migration `0012` preserves place categories in snapshots. Metadata, dates, visibility and copy preserve the existing board format.
- Added MapLibre trip and catalog maps with OpenFreeMap tiles, cluster expansion, place selection, directions, fit bounds and viewport search. Chrome rendered attributed tiles and queried viewport bounds at 390 px. The editor smoke verified pointer and keyboard movement, two-session changes and persistence after reload.
- Adapted the MIT TravelPlanner section picker into `web/components/save-to-board.tsx`. The browser verified selecting a real place and saving it to a newly created private board. Source and notice are in [SOURCE_REUSE_MAP.md](SOURCE_REUSE_MAP.md).
- Public board links can open anonymously. The backend rechecks cached discovery board IDs against public visibility. The Playwright board test passed with independent owner, editor, Viewer and anonymous request contexts. Its checks included cross-session section/item updates, Viewer denial, private 404, reload persistence and session revocation after sign-out.

## 2026-12-02 — Invitations and transactional account email

- Added owner-only email invites with hashed, recipient-bound, expiring tokens in `backend/src/boards/board-invitations.*` and main migration `0013`. The invitation page returns a visitor to the invitation after signing in. Password resets atomically consume the requested link, invalidate outstanding links, and revoke earlier sessions.
- Added branded welcome, reset and invitation templates through the existing Resend integration. Local Chrome and the real Nest API verified invitation ownership, provider-unavailable handling, acceptance by the matching account, single-use redemption, password reset, and denial of prior access and refresh tokens. Disposable links were inserted with hashed tokens. No provider email was sent. Live Resend and Google remain release checks.

## 2026-12-02 — Chat and catalog administration

- Improved the existing Shadcn Space timeline and composer. The composer keeps its draft across failed delivery. Main migration `0014` adds optional client message identifiers for safe retries. The Nest chat service validates conversation reads and applies live board visibility to chat membership. Message history retains IDs and cursor pagination. Chat acceptance is tracked in `web/e2e/chat.spec.ts`.
- Added catalog management for countries, regions, cities, place categories and places under `/admin/places-catalog`. Nest checks staff permissions and passes a server-only credential. Places writes validate geography, invalidate local caches and record actor/target details in the same database transaction. Catalog migration `0001` adds its audit table. The management UI uses existing shadcn components.
- Local browser verified ordinary-user denial, category creation at 390 px, editing coordinates, publishing, fresh public search and audit history. The local API created the city and draft place. The eight Places tests passed, covering internal authentication, safe draft publication, cache invalidation and a durable audit. The production web build emitted the new admin and invitation routes. Current-release provider credentials and published R2 objects remain pending by the local-only verification decision.
- The three-flow Chromium suite passed against the production build and isolated services after fixing duplicate DM creation for people who already shared a group. Chat verifies two-session receipt, reconnect history, retry without duplicate persistence, reload, group history, and access checks for private board chat. A later server-processing run on the same 50-place fixture measured cached p50 0.63 ms and p95 1.83 ms, and uncached p50 13.47 ms and p95 42.54 ms.
- Next highest priority is finishing the web release gate. Remaining work includes catalog media/import controls and app taxonomy, chat attachments, public legal review and provider verification. Capacitor and Expo follow web acceptance.

## 2026-12-02 — Account settings and outage checks

- Added self-service account deletion in `web/components/delete-account.tsx` and `backend/src/users`. Password accounts must confirm the account email and current password. Account and owned boards are removed together, with sessions and live connections revoked. Local Chrome verified a profile update, rejection of a wrong password, deletion and denial of the old refresh token.
- Reused Nest's byte-level image validator in `backend/src/uploads` and retained the multipart contract. Upload names use a server-generated ID and the detected image extension. Static uploads have content-sniffing and sandbox headers. Playwright verified PNG upload/read and rejection of a non-image. Main-app uploads still need R2 storage and lifecycle handling.
- Added public `/privacy` and `/terms` pages linked from registration. Local Chrome verified the routes. The release checklist still requires owner review of the legal copy and actual media retention policy.
- Stopped the isolated catalog after saving a place. The gateway returned 503 and the board retained its snapshot. The production photo optimizer rejected localhost image URLs as expected. Photo rendering was checked using prepared local image fixtures, and production object delivery remains pending.
- Added map-based coordinate picking to board items and catalog forms. Local mobile-width Chrome verified that choosing a point updates the admin form, then confirmed editing and publishing the same record. The production map smoke also verified the bundled MapLibre worker, live tile attribution and viewport search.
- Final local gates passed with backend lint/build, 71 unit tests, 28 HTTP tests, eight catalog tests, the Next production build and all four Playwright workflows. The Playwright board test includes reconnection after a peer edit. Local verification used disposable database instances and a Redis-compatible fixture. The final result leaves deployment, provider and Android acceptance open.

## 2026-12-02 — Private chat photos and catalog photo review

- Extended the shared web chat composer and timeline to send photos with optional captions, keep the photo draft on failure, and load images only when visible. Main migration `0015` stores nullable image metadata. The Nest API reuses upload validation and current conversation permissions for every image request. Existing text messages retain their format and retry behavior.
- Added the main API's private R2 adapter and local private-disk fallback. Browser checks verified recipients received and reloaded a photo, a retried upload produced one message, non-members and anonymous requests were denied, and changing a board to private revoked a guest's photo access. Mocked tests checked the R2 SDK calls and storage errors. Live R2 and retention remain pending.
- Added staff photo provenance and attribution editing to `web/components/admin-place-photos.tsx` and the catalog management routes. Operators can select an existing primary photo. Attribution, cover selection and audit writes commit before cache invalidation. Catalog test coverage also verifies that reimporting an existing photo preserves saved attribution and primary selection. Local Chrome verified the source link and a staff edit at 390 px, then read the updated public credit and audit entry.
- Backend lint/build, 73 unit tests, 28 HTTP tests, Places build and nine catalog tests, the Next production build and four Playwright workflows passed locally. Main migration `0015` was applied only to the disposable test database. The highest remaining application tasks are board and trip taxonomy, admin import operations and production provider verification.

## 2026-12-02 — Native itinerary and Android build work

- The owner brought the Expo build forward and provided the day-grid sketch. `mobile/src/components/board/itinerary-workspace.tsx` and `mobile/src/app/board/[id].tsx` show the selected day, two-column stops, day switching, map access, trip actions and catalog recommendations. The existing stop sheet and drag reorder flow handle detailed edits. The mobile form and Explore picker create itinerary boards. Native freeform editing is deferred.
- Reviewed the selected-day behavior in TREK and TripBuddy. The workspace uses existing Outcasts controls and no copied implementation. The catalog place selection persists title, photo, coordinates, description and category through the board item API. The local API fixture verified three days and four stored catalog snapshots. The map opens on the selected day.
- `mobile/src/app/(tabs)/settings.tsx` uses the existing account deletion API. `mobile/src/app/chat/[id].tsx` supports authenticated image upload, retained photo drafts and retry IDs. `mobile/src/components/chat/chat-photo.tsx` loads each attachment through the private conversation route without a persistent image cache.
- The Explore tab links to `mobile/src/app/catalog.tsx` for destination browsing, paginated place search and place details with photography credits and directions. It shares the existing save-to-board picker with the Explore map. Boards created inline by saving a place start private.
- Backend lint and build passed, along with 73 unit tests and 28 HTTP tests. An initial Expo Android bundle export passed. APK build and Android interaction verification are in progress. No database changes were needed in this pass.

## 2026-12-02 — Board and trip taxonomy

- Added `board_categories` and nullable `boards.category_id` in main migration `0016`, with eight starter themes (beach, city break, mountains, food & drink, road trip, culture, family, nature). The foreign key uses `ON DELETE SET NULL`, so retiring a theme never removes boards. Migration generation succeeded; it has not been applied to a persistent database.
- Added the `taxonomy` module: public `GET /board-categories` for active themes, and staff-only list/create/update/delete under `/admin/board-categories`, guarded by the existing `AdminGuard`. Slug uniqueness conflicts return 409, writes clear the cached explore version and are logged with actor and target.
- Boards accept `categoryId` on create/update and reject inactive or unknown themes; copies keep the source theme. Board detail, the personal board list, feed rows and public profile grids return `category`. Discovery accepts `?category=<slug>` and returns an empty feed for unknown or hidden themes.
- Web adds a theme picker to the board create/edit form, theme chips on board cards and detail, an explore theme filter, and `/admin/board-taxonomy` with create/edit/delete and active/hidden controls. Copy and controls reuse existing shadcn primitives.
- Evidence: backend lint and build pass; 80 unit tests and 5 new HTTP taxonomy cases pass, covering slug conflicts, defaults, cache-version bumps, validation, staff denial and invalid theme assignment. The Next production build emits `/admin/board-taxonomy`. The new screens and migration were not exercised in a browser or against a live database in this pass.
- Remaining release work: apply `0016` to staging, finish the responsive review at the remaining widths, then catalog media/import controls and provider verification.

## 2026-12-02 — Expo trip themes and taxonomy review

- The Expo board form now loads active themes from `GET /board-categories` and saves `categoryId` on create and edit. Board cards on the home feed, following, profile and public profile prefer the theme badge, and the board detail hero shows a theme pill.
- Home discovery adds a theme chip row. For You and Trending pass the selected slug to `GET /explore?category=`, so the public board catalog is filtered server-side; Mine and Following keep their existing scopes. Place catalog filters stay place-specific because themes are board metadata.
- Browser review used the production web build against a local mock API (no live database) at 390 and 1440 px. Selecting Beach filtered 8 loaded cards to 2, City break to 2, the board form reflected the selected theme in `aria-pressed`, and the admin list and new-theme sheet rendered. The 390 px admin table overflowed and clipped its actions, so `/admin/board-taxonomy` now renders stacked cards below `sm` and keeps the table above it. Screenshots are under ignored `tmp/taxonomy-review/`.
- Mobile `tsc --noEmit` and `expo lint` pass; web lint and production build pass. No Android device run was performed, and the mock review did not exercise persistence, mutations or authenticated API permissions.

## 2026-12-02 — Taxonomy responsive review

- Completed the responsive pass for the explore theme filter, board create form and admin taxonomy at 360, 390, 768, 1024, 1280 and 1440 px using the production web build and the local mock API.
- No horizontal overflow at any width. The admin Edit action stayed inside the viewport (right edge 279 at 360, 687 at 768, 943 at 1024, 1071 at 1280), all five themes rendered, and the Beach filter returned its two matching cards at every width. Below `sm` the taxonomy uses stacked cards; from `sm` up the table is used.
- Keyboard focus on a theme chip is visible, and the page renders with reduced motion. Screenshots remain under ignored `tmp/taxonomy-review/`.
- The responsive review is now complete for these screens. Next planned application work is catalog media/import administration, followed by live provider verification; both still require the deployment/storage credentials that are not configured locally.

## 2026-12-02 — Catalog media and import administration

- Added staff photo attachment and detachment to the Places service at `POST` and `DELETE /internal/catalog/places/:id/photos`. Attach accepts public https object metadata, derives the storage key from the object path, and can promote the new photo to the place cover. Each change writes `photo_added`/`photo_removed` to `catalog_admin_actions` in the same transaction and clears public read caches after commit. Detaching the primary photo clears the place cover; stored objects are never deleted.
- Added `GET /internal/catalog/import-report` with published/draft totals, published places with and without a primary photo, photo count, geography counts and up to ten published places missing a cover. The reviewed CLI remains the importer; this is the operator verification view, so no binary upload or network fetch was added.
- The Nest catalog proxy now supports `GET /admin/places-catalog/import-report`, `POST /admin/places-catalog/places/:id/photos` and `DELETE /admin/places-catalog/places/:id/photos/:photoId` with UUID checks and the existing staff guard. The catalog admin page shows import readiness on the places section, and the photo panel can attach a source-attributed photo or detach one after confirmation.
- Evidence: Places build and 10 isolated catalog tests pass, including attach authorization, https validation, duplicate-key conflict, cover promotion, detach cleanup and audit. Backend lint/build, 80 unit tests and 36 HTTP tests pass, including three new proxy cases for report forwarding, attach/detach and UUID/body validation; web lint has 0 errors and the Next production build succeeds. The new admin controls were not exercised in a browser, and attach/detach persistence requires a configured catalog database.
- Remaining media/import work: run the reviewed binary import against persistent PostgreSQL and R2, verify public object delivery, and complete live provider acceptance.

## 2026-12-03 — Board archive and Capacitor Android demo

- Added board archiving. Main migration `0017` adds nullable `boards.archived_at`; `PATCH /boards/:id` accepts `{ archived: boolean }` and the service stores or clears the timestamp. Archived boards keep their days, stops, likes and chat, but are filtered out of Explore, search, following feeds, public profiles and anonymous board reads, and board chat falls back to membership-only access. The web board form exposes Active/Archived, the board list and detail show the state, and the Expo edit form saves it.
- Completed the last itinerary gap: a day's action menu can now copy the whole day, with its stops, into another board the user can edit (the API route already existed).
- Evidence: backend lint and build pass; 80 unit tests and 38 HTTP tests pass, including new cases for the archive flag, its validation and the `board:updated` broadcast. Web typechecks, and the mobile client typechecks and lints.
- Added the Capacitor Android demo at `capacitor/` with application id `app.outcasts.demo`. The wrapper loads a deployed HTTPS web app because the Next.js app is server-rendered; `CAPACITOR_SERVER_URL` bakes the origin at sync time and a bundled launcher sets it on-device when it is not baked in. The WebView refuses cleartext and mixed content, hands external navigation such as Google sign-in to the system browser, and the web layout now uses `viewport-fit=cover` with safe-area padding for notched devices.
- Evidence: `pnpm exec cap add android` synced three plugins (app, splash screen, status bar) and `./gradlew assembleDebug` produced a 4.4 MB APK at `capacitor/android/app/build/outputs/apk/debug/app-debug.apk`. The APK has not been installed on a device, and the demo has not completed the sign-in, board-edit, search and messaging smoke.
- Remaining release work: install both APKs on Android and record the workflow smoke, apply main migrations `0016`/`0017` to staging, and finish provider/R2 acceptance.

## 2026-12-03 — Outscout brand and native discovery

- Applied the Stitch Outscout brand kit to web, admin, transactional email, Expo launcher/splash and the Capacitor launcher. The mobile and web icon adapters render the supplied artwork where the kit has a matching glyph. Signing identities, package names and the `travelboard` scheme are preserved.
- Reworked native Home into an image-led place feed with a category sheet and the existing save-to-board flow. The Search tab uses the Explore PDF layout, with an admin-driven carousel, themed animated page markers, photo shelves, and place and traveler results. The Explore map uses the same search field. Auth screens use the brand artwork and existing photo library. Profile screens use available board photos, and Settings uses grouped account, preferences and support rows.
- Added staff-managed discovery banners. Additive main migration `0018_discovery_banners` supports draft and published content. The public carousel reads published rows in display order. Staff writes validate HTTPS images and append an audit entry. The isolated database applied the migration and a 390 px Chrome workflow verified draft isolation, staff authorization, publishing, the winter icon and the audit record.
- Adapted the pinned MIT ReactiCX Scale Carousel, Scrollable Search, Toast, QR Code and Parallax Header sources. The board share sheet has native QR, Copy link and Share link. The direct board route is retained through sign-in when opened from the QR. The chat composer accommodates the keyboard using the platform resize and avoidance settings. Physical QR scanning and keyboard behavior still require Android device acceptance.
- Backend lint and build passed with 80 unit and 38 HTTP tests. Next production build and Expo Android JavaScript export passed. The refreshed Capacitor demo built with a verified debug signature. The owner requested GitHub Actions for the Expo APK, so local Android packaging stopped. Android interaction smoke remains open. No provider, storage or staging changes were made.

## 2026-12-03 — Local discovery recovery and mobile trip planning

- Set up isolated PostgreSQL databases on loopback port 55432 and migrated both schemas. The local catalog seed reused the reviewed Wikimedia import records and image digests. All 50 places and 50 local WebPs loaded over HTTP. The local web feed returns 200 and shows a public board created through the Nest API.
- Corrected the flat public profile response handling in Expo and reused the validated upload route for profile banners. Web Settings can upload a banner and the public profile displays it. Mobile board dates use the shared calendar field. The day form starts at Day 1 and uses the number of existing sections for the next label. Stop editing, recommendations and the map use the selected day. TREK's `MDayPager.tsx` and `MPlanTimeline.tsx` served as behavior references under the existing licensing decision.
- Replaced the Expo Google map SDK dependency with MapLibre Native and OpenFreeMap. Expo places searches go through the catalog. Google OAuth keeps its own configuration. Added a themed, anchored board menu, neutral light and dark surfaces, shared loading states and input typography, and bundled Plus Jakarta Sans and a Commons board-cover fallback. See [third-party notices](THIRD_PARTY_NOTICES.md).
- Main migration `0019_profile_banners_place_reviews` adds profile banners and a per-user, per-place review. Places migration `0002_place_visit_details` adds tags and opening hours. Place detail in web and Expo exposes both fields, public reviews with signed-in author controls, and destination-local forecasts for the chosen date. The local Taj Mahal record demonstrates verified visitor hours. [Uttar Pradesh Tourism visitor FAQ](https://tajmahal.gov.in/faqs.aspx)
- Local HTTP smoke verified participant and profile lookup, banner bytes and persistence, seeded place search, day-specific board persistence, discovery, hours and tags, anonymous review-write denial, rating validation, review upsert and deletion, a live forecast, invalid calendar dates and unavailable future dates. Chromium at 390 and 1280 px loaded the feed, fallback cover, place credits, visiting hours, weather date changes and review empty state. Backend lint/build and 80 unit plus 38 HTTP tests passed. The Places build and 10 tests passed. Web built and mobile typechecked. Device interaction checks and an updated GitHub Actions APK are pending.
- The initial backend Drizzle invocation used the configured Neon URL because the CLI preloaded the base environment. The hosted schema and journal show the additive review and profile banner migration. The migration config now selects the explicit local development URL before the preloaded URL. The subsequent local migration and all application smoke checks used loopback databases. Hosted Places publication, live email and R2 verification are still pending.

- GitHub Actions run [47080628901](https://github.com/bluehawk1711/travel-board/actions/runs/47080628901) succeeded for commit `9cd14c7`. This follow-up's Expo config resolves the MapLibre plugin and no Google Maps SDK configuration. The new native changes still need their own Actions build and Android device smoke.

## 2026-12-04 — Trip setup, visual board and driving

- Added trip dates or generated days, currency, departure reminders, attributed covers from catalog search, upload and searchable travel buddies. The backend creates selected Editors and days in one transaction. Applied migration 0020 to the loopback application database.
- Added reorderable native day cards and a theme-aware glass trip panel. Existing stop actions move a card to another day. Web keeps the itinerary editor. New chat sends are text and past photos remain permission-checked.
- Added per-day OSRM driving estimates, a catalog search along the road geometry, reusable place snapshots and journals in web and Expo. TREK informed behaviors and Turf supplies corridor distance. Browser smoke verified day switching, private route access, journal photos and persistence, reused stops and a 390 px journal sheet. The 10 Places API tests, 87 backend unit tests and 38 HTTP tests passed. Web production build and Expo type check passed. Expo lint reported 19 warnings and zero errors.
- The release still requires a configured routing endpoint, staging and device acceptance. The native freeform canvas and extended TREK travel features remain outside this delivery.

## 2026-12-04 — Mobile development login recovery

- The configured Expo origin returned ngrok's offline endpoint error on both `/health` and `/auth/login`. The launcher now detects an Expo ngrok URL, checks that the local API answers, starts ngrok on the configured origin and verifies the public health response. Added `-NoTunnel` and local agent logs. The launcher reuses already running local listeners.

## 2026-12-04 — Mobile contrast, discovery photos and navigation

- Fixed foreground and surface colors for search, chat and shared controls. The supplied SVG art uses a theme tint. Home, Search and Settings use more compact headers. The tab highlights animate with reduced-motion support and Android Back follows visited tabs.
- The inspiration filter and Save to board use the same native sheet. The save form uses Android keyboard insets and iOS scroll adjustments. It offers editable boards, day selection and a new-board form.
- Mobile resolves loopback photo URLs from the local seed catalog through the main API. All 50 catalog photos returned valid WebP bytes over the configured Expo tunnel. Published HTTPS photos retain their configured origin.
- The project owner will verify the updated UI and keyboard on their device. Agents do not run mobile device tests.

## 2026-12-04 — Shared sheets and one-tap board places

- The create trip banner grows with the title and uses the shared subtitle line height. Chats use the shared theme-aware filter chips.
- Modal bottom sheets use `mobile/src/components/ui/app-sheet.tsx` for the native handle, title, close button, scrolling and keyboard insets. Converted board actions, place pickers, reports, sharing, budget, map details, reactions, photo editing and account deletion. Added the shared-sheet rule to `AGENTS.md`.
- The native board picker appends a tapped catalog place to the selected day with its photo, coordinates, date and place ID. A form remains available for manual places and other item types.
- TypeScript and lint passed for the changed mobile files. The local API verified that the selected place persisted after an existing stop on Day 2. Backend lint, build, 87 unit tests and 38 HTTP tests passed. The owner will verify the mobile interface on-device.

## 2026-12-04 — Recommendation day picker and Expo app ID

- Recommended place cards open the shared day picker for the current board. Each row shows the day and its date when scheduled. Selecting a day saves the catalog snapshot and opens that day. Days already containing the place are disabled.
- Set the Expo Android application ID and iOS bundle identifier to `com.outscout.app`. Existing board links use the `travelboard` scheme. Native OAuth clients and iOS provisioning must match the new app ID.
- Mobile TypeScript and targeted lint passed. A local PostgreSQL-backed API check saved the same place independently to Days 2 and 3, preserved both visit dates and left Day 1 empty. Backend lint, build, 87 unit tests and 38 HTTP tests passed. Mobile runtime acceptance remains with the project owner.

## 2026-12-04 — Collaborative travel workspace

- Added the Board, Itinerary, Budget and Map tabs to the existing web and Expo trip routes. The two clients share visit types, ordering, itinerary and budget calculations in `shared/`. The web renderer uses React Flow from npm and the native renderer extends the existing Reanimated and SVG canvas. Expo Print provides native PDF integration. The Stitch redesign informed the workspace layout and no TREK implementation source was integrated.
- Applied `backend/drizzle/0021_travel_workspace.sql` to loopback `outscout_app`. It retains existing boards, typed blocks and explicit geometry. It adds visit details, day notes, unscheduled items, itinerary revisions and publication snapshots, budget settings and expenses. The Places database and service remain separate.
- Nest lint and build passed with 94 unit and 38 HTTP tests. The Places build and 10 tests passed. Web production build passed. Expo type check and lint passed with 19 existing warnings. The initial Chromium pass verified actual drag and reload, stale geometry rejection, narrow light/dark layouts, schedule preview and exact planned-to-actual spending. The privacy assertion initially reused the registration cookie. The spec uses an independent anonymous context for the final check.
- Verified 50 local catalog records and 50 WebP primary photos. Measured loopback catalog PostgreSQL through Fastify injection with 50 requests per sample. Cached autocomplete p50/p95 were 0.24/0.74 ms. Uncached p50/p95 were 6.37/9.80 ms.
- Remaining gates include the final workspace browser run, configured OSRM route acceptance, staging migration and owner-run native and Capacitor verification. The next check is the local production web workflow with its API and seeded catalog.

## 2026-12-05 — Premium workspace polish

- Added trip status, planning progress and an actionable budget in `web/components/travel-workspace/trip-overview.tsx` and `mobile/src/components/board/native-travel-workspace.tsx`. Desktop day navigation and a collapsible visit panel sit alongside the canvas. Both canvas renderers use the same ordered visit data and provide a fullscreen destination list.
- Added compact and detailed itinerary views and a generation option for accommodation. Added real category filters and separate Add and Save controls to nearby places. Save-to-board snapshots retain available photo credit. Native current location is requested from the map action. The existing MapLibre and Expo SDK modules provide the platform controls.
- Both production Chromium scenarios passed against the two loopback services. The owner/editor scenario verified trip creation, day and note edits, reconnect, private access and Viewer denial. The workspace scenario verified repeat visits, drag persistence, stale layout rejection, visiting order and map numbering, schedule preview and edit, exact planned-to-actual expense totals, anonymous budget denial, publication and revocation, and preserving destinations and private notes when shortening a trip.
- Visually reviewed the desktop, 390 px light and dark workspaces, fullscreen canvas, budget and itinerary. The browser produced a PDF for the Rajasthan fixture. Extracted PDF text contained the trip and visit titles and excluded the private notes. Local native verification covers TypeScript and lint. Device gestures, native file export, approved route providers and hosted deployment remain release gates.
- The final production build passed a separate Jaipur preview with four real photographed places. The board fit 360, 390, 768, 1024, 1280 and 1440 px without horizontal overflow. The budget tile opened Budget and MapLibre loaded with two numbered stops in the selected day. The visual review used the schematic route because the local API has no configured routing provider.

## 2026-12-05 — Trip invitations, completion and polls

- Migration `0022_board_collaboration` applied to loopback PostgreSQL. It keeps existing trip room and read-cursor records, backfills missing rooms, and stores board completion, pending invitation recipients and one ballot per traveler and poll.
- Web and Expo expose individual, roster and email invitations in Travelers. The recipient can accept or decline in Chats. Standalone groups can invite new members. Board creation and duplication provision a new trip chat, with access following current board membership.
- Admins complete or delete a trip. Members edit an active trip and can duplicate a completed one into a private, editable board. Completion freezes plan writes and outstanding invitations. Group and trip chats support persisted, changeable single-choice votes. Both clients reuse the existing chat components and shared authentication transport.
- Backend lint and build passed with 94 unit and 38 HTTP tests. Local API checks covered Admin assignment, invitations, polling, write denial and editable copies. Separate authenticated sockets verified invitation delivery, chat admission, poll updates and completion. Expo TypeScript and lint passed with existing warnings.
- The production web build passed. Chromium verified individual and group invitations, group creation, live voting, completion and duplication. The existing board workflow passed and the direct chat retry and reconnect case passed on rerun.
- The local email fixture verified recipient binding, single-use acceptance and automatic trip chat membership. Completion keeps accepted invitation records. The account deletion path retries a database deadlock during shared chat cleanup, and all three concurrent disposable account deletions committed.
- Staging migration 0022, real Resend delivery and owner-run Expo device checks remain open.

## 2026-12-05 — Mobile startup recovery

- Deferred `expo-print` and `expo-sharing` imports until itinerary export. Older installed binaries can open the board route and receive the shared update message if PDF printing is unavailable. The existing board route retains its default component export.
- Removed the conflicting Android scheme override and explicitly selected `travelboard` for Google AuthSession URI generation. Package identity stays `com.outscout.app`.
- Mobile API calls send the ngrok browser-warning bypass header and identify HTML tunnel errors. The observed `/health` response from the configured public endpoint was ngrok's offline 404. `start-dev.ps1` sets up the backend tunnel before launching Metro and passes the verified URL to a newly launched Expo process.
- Expo TypeScript, targeted lint, resolved app configuration and PowerShell syntax/preflight checks passed. Isolated JavaScript checks covered loading the PDF module with printing absent, PDF sharing available, printing alone and web printing. Automatic approval review rejected starting the backend and ngrok, so live tunnel recovery and owner-run mobile verification remain pending. Native printing requires an Android binary from the GitHub Actions build with `expo-print` included.
- Backend lint/build and all 94 unit and 38 HTTP tests passed. Final endpoint checks returned local API health 200 and public ngrok health 404.

## 2026-12-05 — Native dependency and router guard follow-up

- Confirmed `expo-print` is declared as `~57.0.2`, installed at `57.0.2`, and resolves Android `expo.modules.print.PrintModule` through existing Expo autolinking. No dependency replacement or config plugin is required. Older installed binaries still require a new GitHub Actions build for native printing.
- Added standard Router error boundaries to the root and board routes. Itinerary presentation disables PDF export with the shared update message when printing is absent. Diagnostics sharing/file export and root push registration defer their optional native imports inside existing error handling, preventing those imports from blocking screen loading. The Router error may follow an earlier failed route import; owner runtime verification remains pending.
- Added `mobile/scripts/check-native-dependencies.cjs` and `trip-pdf.test.cjs`. The audit passed for 26 direct Android and 27 direct Apple Expo native dependencies, all default route exports, and deferred print/share imports. Four isolated PDF helper tests passed for missing printing, available sharing, print-only fallback and web printing. These are static/isolated JavaScript checks; no Metro, emulator, simulator, device or native build was launched.
- All three native build workflows run the dependency audit and PDF regressions before compiling. Removed post-install dependency-cache restoration from production Android and iOS workflows. This avoids overwriting the installed lockfile dependencies with a stale module tree. Updated the Android workflow package summary to `com.outscout.app`.
- Mobile TypeScript passed; lint reported zero errors and 19 existing warnings. Backend lint/build, 94 unit tests and 38 HTTP tests passed. No database changes or external source copying. Next gate: owner installs the fresh CI APK, clears any failed Metro route cache for development, and verifies navigation and PDF export.

## 2026-12-06 — Login database recovery

- Reproduced login HTTP 500 through localhost and the working ngrok tunnel. The configured local app database refused connections at port 55432; API liveness still returned 200. Started the existing PostgreSQL cluster without resetting data or applying migrations. The same deliberately invalid login then returned the expected 401 on both origins. The documented demo account also returned 401, so a successful owner-account sign-in was not claimed.
- `start-dev.ps1` now resolves the effective API database configuration and starts the existing managed loopback cluster before launching servers. `scripts/setup-local-postgres.ps1 -StartOnly` preserves all databases and configuration. `backend/scripts/dev-database.cjs` checks a bounded SQL connection, and the launcher stops on failure. Hosted configurations remain unmanaged, and `-Check` launches nothing.
- PowerShell syntax, dry-run startup, idempotent cluster start, hosted-config inspection and a failed-connection check passed. Backend lint/build, 94 unit tests and 38 HTTP tests passed. No auth code or credentials changed. No mobile runtime or device testing was performed.

## 2026-12-06 — Canvas UI runtime crash

- The board card drag, resize and pinch handlers called the plain JavaScript `clamp` helper synchronously on the UI runtime. Day-frame finalization did the same with `snap`. Marked both pure maths helpers as worklets in `mobile/src/lib/canvas-geometry.ts`, retaining their behavior in ordinary JavaScript callers. The snapping grid is resolved inside the function body so its captured value is available when the serialized worklet executes.
- Added `mobile/scripts/canvas-worklets.test.cjs` and `pnpm test:canvas` to all three native build workflows. Two isolated tests compile the actual geometry module using the installed Worklets plugin, verify worklet metadata, and execute serialized functions with captured closures in a separate JavaScript context. They cover canvas bounds, travel zoom limits, signed positions and default/custom snapping grids. The tests passed without a mobile runtime.
- Reviewed the remaining canvas animation and gesture callbacks: JS persistence, selection and cursor callbacks already cross through `runOnJS`; animation helpers come from Reanimated. Mobile TypeScript passed and lint reported zero errors with 19 existing warnings. No native dependency changes or local app builds. The owner still verifies dragging, resizing, pinch zoom and day-frame gestures on the device after reloading the updated JavaScript.

## 2026-12-06 — Search banner carousel

- Installed the requested ReactiCX `scale-carousel` with `pnpm dlx reacticx add scale-carousel` and switched Search to `mobile/src/shared/components/molecules/scale-carousel`. Adapted the generated component to report the snapped index, use reduced-motion-safe scaling, and align its snap and animation progress with the item width. Existing haptic feedback remains.
- Increased the Search hero from 178px to a responsive 210–232px and adjusted item width so the next collection remains visible at the edge. The dynamic snow, sun, wave and trail pagination animation remains tied to the active banner.
- Updated the source reuse map and design-system reference. Verification is static only; the owner performs visual and device acceptance. No emulator, simulator or device was opened.

## 2026-12-07 — Server-selected Places routing

- Added a capability-aware provider registry for Google and TomTom search operations. Places API operations can be routed independently through `PLACES_SUGGEST_PROVIDER`, `PLACES_DISCOVER_PROVIDER` and `PLACES_NEARBY_PROVIDER`; a selected adapter must pass its existing credential, terms, retention/display and billing gates. The variables are unset in the example config, so the curated local catalog remains the normal default.
- Added authenticated, `no-store` provider-neutral Nest and Places routes. Client payloads do not select a paid provider. Details resolve through the original provider reference to preserve source identity and session scope. There is no automatic cross-provider fallback: changing providers during autocomplete would break session affinity, while quota-triggered fallback could create unintended billed calls.
- Verification: backend lint and build passed; 98 unit tests and 39 HTTP tests passed. Places API build passed, all 31 tests passed, and Drizzle migration check passed. Provider calls were mocked; no paid live request or provider account was exercised. Provider routing remains unset; commercial results are not wired into web/mobile search or board saving. Mobile runtime remains owner-verified.

## 2026-12-07 — Native haptic preference

- Added `mobile/src/lib/haptics.ts` as the only Expo haptics integration. It supports selection, impact and notification feedback, ignores web/unsupported-device errors, throttles closely spaced events, and stores a device-local opt-out in AsyncStorage. The board workspace tabs, canvas layout save, carousel snap and swipe Toast now use the shared helper. Settings exposes an accessible Haptic feedback switch.
- Verification: mobile TypeScript passed; Expo lint passed with 0 errors and 19 existing warnings. No emulator, simulator or device was started. Owner runtime acceptance and wiring feedback into the remaining key actions are still pending. Notification sound remediation and its separate owner device check are recorded below.

## 2026-12-07 — Provider cache-policy enforcement

- Added a central Places API cache-policy registry for Google and TomTom. It also returns an immutable deny-all policy for unknown provider IDs. Provider registration fails closed if any cache layer, stale response or nonzero TTL is enabled before an approved cache implementation exists. Existing local catalog caching stays on its separate path.
- Verification: Places API build and 32 mocked tests passed, including unknown-provider policy denial and existing no-store route checks. No database migration or live provider call was needed. Usage dashboards, cost reconciliation, targeted purge tooling and client provider integration remain outstanding.

## 2026-12-07 - Paid-provider request caps

- Extended paid-provider reservations to enforce provider-wide daily/monthly and per-user daily/monthly caps atomically in Places PostgreSQL. Reservations are counted by operation and roll back together if either scope is exhausted; provider calls remain fail-closed when accounting is unavailable. User scope keys are SHA-256 hashed, and prior-month user counters are pruned at the first reservation in a new UTC month.
- Both commercial providers now require all four positive request caps in addition to the existing credentials, contract attestations and billing controls. Added Places migration `0004_parallel_synch`; it backfills existing monthly rows safely, adds operation counts and creates the user-scope counter table. Migration `0004` is generated but unapplied.
- Verification: Places API TypeScript build passed, all 34 tests passed including provider operation-contract, PGlite accounting and authenticated diagnostics checks for user/provider daily limits, monthly limits, rollback and operation counts, and `drizzle-kit check` passed. No migration was applied to a persistent database and no live commercial-provider call was made. Added protected `GET /internal/usage/providers`; monetary cost reconciliation, dashboard presentation and alerting remain outstanding.

## 2026-12-07 - Push routing and Android default sound

- Kept the registered token's platform when querying recipients. Expo tokens now use Expo Push Service batches (maximum 100) with `sound: "default"` and the `outscout-updates` channel; native FCM tokens use individual Firebase HTTP v1 messages with bounded concurrency, Android `channel_id`, and APNs default sound. FCM's single-token request contract is respected. Web Push subscriptions are skipped rather than misrouted to Firebase.
- Mobile creates `outscout-updates` before requesting an Expo token, requests notification permission first, and uses the same channel ID as the Expo config plugin. The Android channel intentionally has no `sound` resource field; Android supplies the system default. Optional `EXPO_ACCESS_TOKEN` is server-only and only needed when Expo Push Security is enabled. A native rebuild is needed to embed the configured default channel; existing Android channel user settings remain OS-managed.
- Added backend transport tests and mobile static checks for channel consistency, ordering and sound payloads; added the checks to Android/iOS native build workflows. Verification: backend build and full `pnpm lint` passed; 101 unit tests and 39 HTTP tests passed. Mobile TypeScript passed; Expo lint had 0 errors and 19 existing warnings. PDF, canvas, API transport and notification static suites passed, and the Android native dependency/config checks passed. Expo config resolution confirms the configured channel. No mobile app, emulator, simulator or device was launched. Owner acceptance of notification sound and background delivery remains pending; tap routing was added in the follow-up below.

## 2026-12-07 - Notification category preferences

- Added typed default-on notification categories to shared `UserSettings` and generated app migration `0024_silent_paladin`; existing users receive all-enabled defaults. Web and Expo settings patch individual categories without resetting other choices. Backend delivery combines category preferences with the global push switch, and trip reminders use the same preference-aware transport.
- Existing event types map to board activity, messages, trip reminders and social follows. Poll messages, authenticated invitations, place add/edit/save/remove events, and applied/manual itinerary updates also use their own categories. Inbox rows remain stored independently from push delivery. Mention, announcement and checklist event sources are not wired yet. Per-board mute remains pending.
- Verification: backend lint/build, 109 unit tests, 39 HTTP tests and Drizzle migration check passed. Migration `0024` was applied to the local loopback `outscout_app` database; staging/hosted application remains pending. Web production build and mobile TypeScript passed. Expo lint had 0 errors and 19 existing warnings. Android native dependency checks and static PDF, canvas, API and notification tests passed. No mobile device was started or used.

### 2026-12-07 — Poll push preferences

- Poll messages now use the user's `polls` push category instead of the generic `messages` category. They remain normal chat messages in the in-app inbox and preserve the existing conversation deep link and message handling.
- Authenticated board and group invitations now send push notifications using the `boardInvitations` preference. Tapping opens the chat tab where the existing invitation inbox is available. Unregistered email invitations continue using the existing acceptance link.
- Place additions, edits, saved place copies and removals now send a preference-aware push to other board collaborators. The acting member is excluded, and canvas moves/reordering do not produce push noise.
- Applied itinerary generation and manual itinerary edits now notify other board collaborators using the `itineraryUpdates` preference. Previews and reads remain silent; the push contains only the trip title and board link.
- Expo notification responses now map chat, board, follower and collaboration-invitation payloads to existing routes. Both foreground taps and a response retained from cold start are handled; duplicate delivery is ignored, and unauthenticated routing waits for session hydration. Expo SDK 57 listener and response-clear APIs are used. Native tap acceptance remains with the owner.
- Added notification-service, invitation, place-change and itinerary-update push coverage. Backend lint/build and the complete suites passed (109 unit and 39 HTTP tests). Mobile TypeScript and notification routing static checks passed. No device testing was performed.
- Remaining category event sources include mentions and announcements. Migration `0024` is applied and verified in the local migration journal; no hosted database was touched.

## 2026-12-08 - Checklist push preferences

- Checklist board blocks now notify other board collaborators when created, edited or removed. Notifications respect each recipient's `checklistAssignments` preference, exclude the actor and link to the board. Checklist block order and canvas changes remain silent.
- Mobile already routes board-targeted notification payloads to the board screen; the static routing check now covers the checklist event type.
- User mentions remain unsupported: chat has no stable username or explicit mention-target model, so arbitrary `@text` is not treated as a user notification. Announcement notifications and per-board mute remain pending.
- Verification: backend `pnpm lint` and `pnpm build` passed; `pnpm test -- --runInBand` passed 110 unit tests and 39 HTTP tests. Mobile notification routing static checks passed (4/4). No device, emulator or simulator was started.

## 2026-12-08 - Conversation user mentions

- Added searchable member-only mention pickers to web and Expo chat composers. Selecting a person inserts a stable `[[user:<uuid>:<name>]]` token into the existing message body. Web and mobile render user and board tokens as rich references; tapping a user mention opens their profile. Conversation list previews and notification excerpts show human-readable names instead of token syntax.
- The chat API parses and de-duplicates mention targets, caps each message at 20 distinct people, checks targets against active conversation access (including board roster access), and replaces client-supplied names with current database names before persisting. This reuses the existing message body and requires no database migration.
- Mentioned recipients receive an in-app `MENTION` notification and a push under the `mentions` preference. If that category is muted but `messages`/`polls` is enabled, a chat notification push is used as fallback. Mentioned users are excluded from the normal recipient push, preventing duplicate alerts. Mobile deep links use the existing conversation notification route.
- Added shared token/parser, backend membership validation, notification fallback and push preference tests. Updated the API contract, architecture, feature matrix, master plan and V1 status. The earlier 2026-12-08 checklist note records the state before this implementation; this entry supersedes its mention-status statement.
- Verification: backend lint and Nest build passed; backend unit tests passed (118 tests across 22 suites) and HTTP tests passed (39 tests across 6 suites). Web lint passed with 14 warnings and no errors; Next production build passed with the existing `metadataBase` warnings. Mobile TypeScript passed; Expo lint passed with 0 errors and 19 warnings. No emulator, simulator or device was started; mobile runtime acceptance remains with the project owner. No migration was generated or applied.

## 2026-12-08 - Per-member board content permission

- Added the persisted `editBoardContent` member override. Existing roles remain the defaults: Editors can edit, Viewers are read-only; an Admin can explicitly grant or restrict the capability. Resetting to `null` returns to the role default, and changing a member's role clears their override.
- Enforced the effective permission in `BoardsService.requireWorkspaceMember` for the existing editor-gated REST writes. The override does not grant lifecycle or member-administration rights, and completed boards remain read-only. Permission data appears in board detail and member-list responses.
- Added allow/restrict/reset actions to the web member sheet and Expo `AppSheet`. Admin-only changes are broadcast as a board update so collaborators refresh their permission state.
- Main migrations `0025` and `0026` add the override table and keep grants stable if the acting Admin account is deleted. Applied both to the local loopback `outscout_app`; no hosted database was touched.
- Updated the permission matrix, API contract, architecture, feature matrix, master plan and V1 plan/status. The next product feature is a complete shared board checklist; existing checklist blocks and push events are not that feature.
- Verification: backend lint/build and 124 unit plus 40 HTTP tests passed. Web lint passed with 14 existing warnings and the production build passed with the existing `metadataBase` warnings. Mobile TypeScript and Expo lint passed; Expo lint has 19 existing warnings. No emulator, simulator or device was started; native runtime acceptance remains with the owner.

## 2026-12-08 - Shared and personal board checklists

- Added dedicated checklist group/task tables in main migration `0027`, then applied the additive migration to the verified local loopback `outscout_app`. No hosted database was touched.
- Added member-scoped checklist API for ordered shared groups and creator-private lists, including task create/edit/delete, assignment, due date, priority, completion actor/time, and exact-set reordering. Shared authoring uses effective board content-edit access; a member assigned to a shared task can mark only that task complete. Private list data is filtered to its creator, and private tasks cannot be assigned to other members. All checklist writes reject completed boards.
- Added assignment push notifications under the existing `checklistAssignments` preference and a `checklist:changed` board event that includes no group/task IDs or private content. Web clients refetch through the authorized endpoint.
- Added a Board options checklist sheet in the web app with shared/personal list creation, task management, assignment to current members, date/priority controls, completion and reorder actions. Existing typed `CHECKLIST` board cards remain separate.
- Added backend service tests for private-list isolation, assigned Viewer completion, edit denial for other Viewers and private assignment limits. Updated API, architecture, permission, master-plan, feature-matrix and V1 status documentation. The next slice is Expo checklist UI; templates and announcements/notes follow later.

## 2026-12-08 - Expo checklist parity

- Added native API contracts and React Query methods for the existing checklist routes. The Expo Board options sheet now opens an `AppSheet` for shared and personal lists, task creation/editing/deletion, member assignment, due dates, priority, completion history and accessible up/down ordering controls.
- Shared-list authoring follows the effective content-edit permission. Members can create and manage only their own private lists; assigned members can complete their own shared task. Completed boards remain read-only. Checklist queries include the current user in their cache key because the server response includes only that user's private lists. `checklist:changed` invalidates the corresponding member-scoped query.
- Mobile TypeScript passed and Expo lint passed with 0 errors and 19 existing warnings. No simulator, emulator or physical device was launched; owner acceptance remains pending. Experience-specific templates remain follow-up work.

## 2026-12-08 - Board announcements

- Added main migration `0028` for board announcements, member read receipts, a single-pin-per-board partial unique index and the `BOARD_ANNOUNCEMENT` inbox event. Applied it only to the verified local loopback `outscout_app`; hosted application remains pending.
- Added member-readable announcement routes and editor-guarded create/edit/pin/delete operations. Completed boards reject edits. Read is idempotent, returns the current member's timestamp, and does not expose reader identities. Realtime updates publish only board and actor IDs.
- Web and Expo Board options now open announcement sheets with create/edit/delete, pin/unpin, read receipts, and optional creation notifications. Inbox notifications and pushes use the existing `announcements` preference. A pinned update is shown inline on the web board.
- Added service tests for editor denial and read receipt idempotency/board scope. Backend lint/build passed, 131 unit tests and 40 HTTP tests passed, mobile TypeScript passed, and the Next production build passed with its existing `metadataBase` warnings. Expo lint remains to be run after this feature. No simulator, emulator or device was started.
- Updated the API contract, architecture, permission matrix, feature matrix, master plan and V1 status. Shared/private board notes are now the next productivity feature; checklist templates and owner-run mobile acceptance remain open.
- Verification: Nest lint/build passed; backend suites passed (128 unit tests in 23 suites and 40 HTTP tests in 6 suites); Drizzle journal check passed; migration `0027` applied locally. Web lint passed with 0 errors and 14 warnings; Next production build passed with the existing `metadataBase` warnings. No emulator, simulator or device was started; mobile runtime acceptance remains with the project owner.

## 2026-12-08 - Shared and personal board notes

- Added main migration `0029` for independent board notes with shared or creator-private visibility, optional board-place and trip-day references, and cascade-safe reference cleanup. Applied the migration to the previously verified local loopback `outscout_app`; no hosted database was touched.
- Added member-scoped list and CRUD routes. Shared note writes use effective content-edit permission; any member can create and manage their own personal notes while the board remains editable. The API hides another member's private notes, rejects cross-board references, and rejects writes after board completion. Notes are not part of board detail/public presentation serialization or board duplication.
- Added note management sheets to web and Expo Board tools. Notes support multiline text and safe HTTP(S) links, optional place/day linking, explicit visibility, edit/delete actions, and viewer-scoped query keys. Existing-note edits autosave after an 800 ms idle pause; initial note creation remains explicit. `note:changed` sends only board/actor IDs; clients refetch authorized data.
- Added authorization and cross-board-reference tests. Verification: backend lint/build passed; 134 unit tests (25 suites) and 40 HTTP tests (6 suites) passed; Drizzle journal check passed. Local migration `0029` applied. Targeted web lint passed and the Next production build passed with the existing `metadataBase` warnings. Mobile TypeScript passed; Expo lint passed with 0 errors and 19 existing warnings.
- Updated API, architecture, permissions, feature matrix, deployment, master plan, V1 plan/status and this progress log. The next planned slice is profile privacy/follow requests; optional checklist templates remain a follow-up. No emulator, simulator or device was started, and mobile runtime acceptance remains with the owner.

## 2026-12-08 - Private profiles and follow requests

- Added main migration `0030_rapid_logan` for `users.private_profile` and `follow_requests`. Existing users retain their historical public visibility; new users default to private. Applied migration `0030` to verified loopback `outscout_app` after starting the stopped local PostgreSQL cluster. No hosted database was touched.
- Private profile responses expose only identity basics until the viewer is an approved follower. Public profile boards and followers/following lists use the same service-layer access check. Profile Settings can change visibility. Public-profile follows remain immediate; private-profile follows create requests that can be canceled, accepted or declined. Acceptance atomically records the follow. Owners can also remove a follower from their list.
- Follow writes lock and read the profile privacy row in the same transaction as the follow/request mutation, preventing a concurrent public/private switch from creating a stale pending request. Request creation is idempotent, follow-request inbox/push uses the Social follows preference, and clients scope profile and request caches by viewer.
- Web and Expo profile screens expose request management and private-profile state. The web/mobile follower list includes owner-only removal actions. Added service tests for private request creation, duplicate suppression, public follows and denial of private follower lists.
- Verification: backend lint/build passed; full Jest suite passed 139 unit tests in 26 suites and 40 HTTP tests in 6 suites. Drizzle journal check passed. The Next production build passed; targeted web ESLint passed with no warnings. Mobile TypeScript passed; Expo lint passed with 0 errors and 20 warnings. No emulator, simulator or physical device was started; owner mobile acceptance remains pending.
- Updated API contract, architecture, permission matrix, deployment instructions, master plan, feature matrix and V1 plan/status. Next product slice: blocking and reporting with server-side interaction checks, followed by saved places. Existing typed board `CHECKLIST` blocks remain separate from checklist groups/tasks.

## 2026-12-09 - Blocking, reports, saved places and safe duplication

- Fixed the uncommitted follow-service block checks that referenced undefined `or`, `target` and `requesterId` identifiers. The backend build and full test suite were red on arrival; they are green after the fix.
- Added main migration `0031` covering `user_blocks`, user-target board reports and the private `saved_places` snapshot table. `drizzle-kit check` passed. Applying it to the local loopback database was blocked by the environment: PostgreSQL 18 starts and accepts TCP on port 55432, but every client backend exits with Windows exception `0xC0000142`, so `psql`, `pg` and `drizzle-kit migrate` all see a reset connection. No hosted database was touched.
- Blocking: authenticated owner-scoped list/block/unblock routes, symmetric checks in follows, chat start/send, user search, profile content/follower lists, and public-board copying. Blocking also clears follows and pending requests both ways and mutes social notifications. Web and Expo profiles expose block/unblock and account/board reporting with the shared report reasons.
- Saved places: owner-scoped list/ids/save/remove routes store a server-validated first-party catalog snapshot. Provider-gated commercial results stay transient. Web and Expo place details toggle saving, and both clients render a viewer-scoped saved-places list with removal.
- Public-board duplication now retains experience type/activity preferences, keeps the copy private, strips private member notes/costs for non-members and reports a blocked pair as not found instead of revealing the block.
- Verification: backend ESLint and Nest build passed; 143 unit tests (27 suites) and 40 HTTP tests (6 suites) passed, including four new saved-places tests. Web `tsc --noEmit`, ESLint (0 errors, 13 existing warnings) and the Next production build passed with the new `/saved-places` route. Mobile `tsc --noEmit` passed and Expo lint reported 0 errors with 20 existing warnings. Migration `0031` remains unapplied; browser/API multi-account acceptance and owner-run device checks remain pending. No emulator, simulator or physical device was started.
- Updated API contract, permission matrix, feature matrix, V1 plan/status and this log. Next step is applying `0031` on a working local or staging database and running the acceptance checks, then the optional checklist templates/staged creation flow.

## 2026-12-09 - Staged creation and experience checklist templates

- Added a shared starter-checklist catalogue keyed by experience type, with activity-derived planning tasks. The catalogue is shared by the API, web and Expo so copy and group identity stay consistent.
- Added `POST /boards/:boardId/checklists/template`. It requires effective content-edit access, an editable board and valid selected group keys; it skips shared list titles that already exist so retries never duplicate lists. Two service tests cover selected-group application and idempotency.
- Web and Expo creation now use three stages: experience and activities, plan details (reusing the existing board form with the experience step locked), then an optional starter checklist. The board is created at the end, the selected starter lists are applied, and failures surface without blocking an otherwise-created plan.
- Board checklist sheets in web and Expo now offer the same starter lists for existing boards, filtering out lists already present.
- Verification: backend ESLint, Nest build, 145 unit tests (27 suites) and 40 HTTP tests (6 suites) passed. Web `tsc --noEmit`, ESLint (0 errors, 13 existing warnings) and `next build` passed. Mobile `tsc --noEmit` passed; Expo lint reported 0 errors and 20 existing warnings. No emulator, simulator or device was started.
- Updated API contract, architecture-independent feature matrix, V1 plan/status and this log. Migration `0031` remains unapplied because the local PostgreSQL cluster terminates client backends with `0xC0000142`; browser multi-account and owner-run device acceptance remain pending.

## 2026-12-11 - Mobile onboarding and signup preferences

- Replaced the old four-slide Expo intro with the supplied first-run flow: welcome screen, plan choice, then up to three interest tiles. Updated the launch splash to use the Outscout wordmark. The flow uses `mobile/assets/onboarding-images/`, the shared Outscout accent, accessible selection states and reduced-motion-aware transitions while retaining existing auth navigation. The native splash config requires a rebuilt Expo binary.
- Onboarding choices persist locally until registration. Email signup submits them with the account request. Mobile Google signup submits them in the verified token exchange; the API stores them only when creating a new Google account and never overwrites an existing user's preferences.
- Added server-side DTO validation and main migration `0032_round_stark_industries` for the plan, interest array and completion timestamp. The guarded Admin account catalog shows readable labels and completion time.
- Migration `0032` was applied with `0031` to the existing loopback `outscout_app`. The local cluster was started with `scripts/setup-local-postgres.ps1 -StartOnly`; the command used `backend/.env.local`, and the managed Neon URL in `.env` was not used.
- Updated API contract, architecture, deployment notes, master plan, feature matrix, V1 plan/status and this log. Verification passed: Nest build and targeted backend ESLint; mobile and web TypeScript; targeted mobile and web ESLint; `app.json` parse; Drizzle journal check. A loopback query confirmed all three onboarding columns and the latest local migration journal entry. Automated test suites were not run in this pass. No emulator, simulator or device was started; mobile runtime acceptance remains with the owner.

## 2026-12-11 - V1 review and mobile interaction refresh

- Rebuilt mobile creation around the supplied experience imagery and palettes. Added suggested and custom activities, a Standard format preview, a locked Freeform preview and an opt-in starter checklist. New mobile plans default to private. The current session retains edited details while moving between steps. New plans enter the workspace and existing plans open the overview with a member entry point and cover attribution.
- Shared one photo masthead across own and public mobile profiles. Added native share for the current profile, kept saved boards in Saved, and restricted the active trip card to current trip memberships. Refined the chat inbox and the thread composer using the same accent and contrast tokens.
- Replaced the separate chat mention entry points with suggestions at the caret on web and mobile. The composer displays names and submits the existing server-validated ID tokens. Added regressions for names and emails, insertion before punctuation and edits to selected mentions.
- Restored shared Outscout orange for primary mobile actions and connected haptics to interaction and completion events. Android uses the Expo system effects, including confirmation and card pickup. Settings continues to control the preference. [Expo Haptics reference](https://docs.expo.dev/versions/latest/sdk/haptics/)
- Corrected board-list access before projecting rows. Current members and owners retain access. Public saves disappear from non-members' lists after they become private or archived. PostgreSQL fixture checks ran inside a rolled-back transaction on the local database and verified visibility plus experience metadata.
- Backend lint and build passed. All 148 backend unit tests, 40 HTTP tests, and 34 Places API tests passed. The Places API and Next production builds passed. Next reported its existing `metadataBase` warnings. Expo lint had zero errors and 19 existing warnings. The native dependency preflight, 2 canvas worklet checks and 4 notification checks passed. Visual behavior and physical haptics remain pending owner device acceptance.
- The V1 status tracks remaining work on granular authorization, social discovery, provider activation, staging rollout, production performance measurement and owner-run acceptance.

## 2026-12-14 - Lightweight board overview, group details and push muting

- Added `GET /boards/:boardId/overview` as a compact projection. It limits place previews to eight, uses stored canvas coordinates for the board preview and geographic coordinates only for the schematic map preview, and omits member identities, budget, checklist counts, itinerary revision and announcements from anonymous public-board responses. Private and archived boards continue returning not found to non-members.
- Existing board routes open the lightweight overview in web and Expo. Explicit editor parameters preserve new-board entry, existing editing links and the separate Open Board action. Expo lazy-loads the editor. The Expo focus hook uses the already-installed Expo Router package; no navigation dependency was added.
- Every group conversation, including board-created groups, opens group details. The details page has a distinct link to its connected board and member administration. Per-board notification mute is backed by migration `0034`, filters board-related push including board chat, and leaves inbox entries and standalone group chat delivery intact.
- Added the repository dependency rule to inspect installed APIs first and avoid packages for small helper behavior.
- Verification passed backend lint/build, 161 unit tests across 29 suites, and 44 HTTP tests across 7 suites. Places API build and all 34 tests passed. Mobile TypeScript, native dependency/route preflight and Android Expo JS export passed. Device-free mobile tests passed: PDF 4, canvas worklets 2, API transport 5, notifications 4 and Select positioning 7. Expo lint reported 18 warnings and 0 errors. Web TypeScript, ESLint (13 existing warnings, 0 errors) and production build passed. No emulator, simulator or device was used; visual/runtime acceptance remains owner-run.
- Migrations through `0034` are applied to local loopback `outscout_app`; staging/production rollout remains required. Commercial-provider credentials and terms, additional per-capability permissions, deeper performance baselines and browser/device acceptance remain open roadmap gates.

## 2026-12-14 - Android release signing key rotation

- Generated a dedicated RSA-3072 Android upload keystore and rotated the four GitHub Actions signing secrets. The private PKCS#12 keystore and a DPAPI-protected password backup are kept outside the repository on the signing workstation; no secret material is tracked.
- The production AAB workflow is running against the replacement key and validates the bundle signature against that certificate. Its run summary now prints the upload certificate SHA-1 for Play Console and Android OAuth configuration.
- Android release APK builds now fail closed if any signing secret is missing. They can no longer silently use the debug keystore and produce a release artifact with a misleading certificate.
- Upload certificate SHA-1: `64:7D:D9:9C:D0:CE:D1:70:B0:EC:1F:C8:DB:C9:79:7D:EE:8F:48:4E`. This is the upload key fingerprint, not necessarily the Play App Signing fingerprint used by Play-installed builds. Register the public upload certificate in Play Console or complete an upload-key reset if the existing Play upload key differs; register the Play app-signing SHA-1 separately for Android OAuth when Play App Signing is enabled.
- Remaining external setup: Google Cloud/Play Console certificate registration requires the project owner’s account access. A successful signed AAB build does not itself update OAuth client registrations or prove Play Console will accept a newly rotated upload key.

## 2026-12-14 - Android version code 104

- Set the Expo Android app config, Expo native Gradle project and Capacitor demo Gradle project to version code `104`.
- Added manual `version_code` inputs, defaulting to `104`, to the production AAB, Android APK and Capacitor build workflows. A dependency-free Node script validates the input and updates Expo config plus the respective generated Gradle project; tag-triggered builds use the checked-in Expo value.

## 2026-12-15 - Restore Play-compatible Android upload key

- Restored the original CI upload keystore from the user-only backup at `C:\Users\Dell\AppData\Local\Outscout\AndroidSigning\`. Its SHA-1 `44:97:12:4E:F2:27:95:97:3B:6B:E6:C8:EC:CD:45:94:3A:71:25:B0` exactly matches the pre-rotation AAB certificate. The nearby `mobile/release.jks` file has a different certificate and is not used.
- Validated the DPAPI-protected password under the current Windows account, confirmed alias `outscout-upload`, and confirmed it unlocks the private key. Restored all four GitHub Actions Android signing secrets to this key; local password values remain only in ignored `mobile/.env` and are not committed.
- Added a local copy as `mobile/outscout-upload.p12` and put the path, type, alias and passwords in ignored `mobile/.env`. Verified the copy matches the external keystore byte-for-byte and confirmed both paths are ignored by Git.
- The replacement key's SHA-1 `64:7D:D9:9C:D0:CE:D1:70:B0:EC:1F:C8:DB:C9:79:7D:EE:8F:48:4E` was the reason the replacement AAB no longer matched the Play upload certificate. The version-104 production run using that replacement key completed successfully, but its bundle must not be uploaded to the existing Play app. Production run [49461084715](https://github.com/bluehawk1711/travel-board/actions/runs/49461084715) completed successfully at version code `105` with the restored key and passed the workflow's AAB signature verification.
- Google Cloud Android OAuth setup must use package `com.outscout.app` and an SHA-1 fingerprint, not SHA-256. For sideloaded builds use the restored upload SHA-1; for Play-installed builds add the distinct Play App Signing SHA-1 from Play Console App integrity. The Console credential itself still needs owner access to create/update.

## 2026-12-16 - Production schema repair, Cloudinary fallback and Render guide

- Applied all pending migrations through `0034` to the production Neon database in `backend/.env` (35 migrations, 40 public tables). The missing onboarding/privacy columns in `users` were the cause of the `/auth/login` and `/auth/refresh` query failures.
- Seeded the production staff admin `admin@outscout.app` with `admin_staff=true`; credentials were written to the ignored `tmp/prod-admin-credentials.txt`. Existing board categories remain available. The demo seed is not for production.
- Added Cloudinary image storage. Public uploads use Cloudinary when `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY` and `CLOUDINARY_API_SECRET` are set. Private chat images use R2 when configured and fall back to Cloudinary when R2 is absent or fails, then to local disk only when neither is configured.
- Added [RENDER_DEPLOYMENT.md](RENDER_DEPLOYMENT.md) with full Render settings, Neon/Upstash/OAuth/Resend/Cloudinary/TomTom environment variables, migration commands, TomTom gates and verification checks.
- Fixed Cloudinary service injection so the chat storage provider resolves at Nest startup. Local production login against the migrated database returned HTTP 201. Render login still returned HTTP 500, which means the live Render service is using a different `DATABASE_URL` or an older deploy; copy the current `backend/.env` value into Render and redeploy.

## 2026-12-16 - Full deployment documentation and stale-doc audit

- Expanded [RENDER_DEPLOYMENT.md](RENDER_DEPLOYMENT.md) to cover web hosting (Render/Vercel), Expo builds and GitHub Actions secrets, Capacitor, Google OAuth on every client, Resend, Cloudinary/R2 precedence, catalog import R2 requirement, map tiles, OSRM, weather, Expo Push/FCM, web push absence, and a full checklist and troubleshooting table.
- Passed `EXPO_PUBLIC_WEB_URL` into the Android APK/release AAB and iOS workflows from repository secrets so shared board links use the deployed web origin.
- Updated [DEPLOYMENT.md](DEPLOYMENT.md), [ARCHITECTURE.md](ARCHITECTURE.md), [FEATURE_MATRIX.md](FEATURE_MATRIX.md), [V1-IMPLEMENTATION-STATUS.md](V1-IMPLEMENTATION-STATUS.md), [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md), [PLACES_DATA_PIPELINE.md](PLACES_DATA_PIPELINE.md), [MASTER_PLAN.md](MASTER_PLAN.md), [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and the root readme for the current six-stage web creation flow, Cloudinary storage and deployment behavior.
- Rechecked the live Render Main API at 2026-12-16 06:10 UTC: `/health` returned `Hello World!`, while `POST /auth/login` with the seeded admin still returned HTTP 500. The service must be given the exact `backend/.env` `DATABASE_URL` and redeployed; the schema and seed live in that database, not in the build. Local production login against that database returned HTTP 201.
- Added the original Android signing values as GitHub `production` environment secrets and bound `Build Android Production` to that environment. The standard APK workflow continues reading its repository-level signing secrets. Future production AAB builds will resolve the production environment values.

## 2026-12-16 - Production service and schema smoke checks

- Checked live Main API, web, Places API, Upstash and both Neon databases using the ignored root `.env.prod` without printing its values. Main API health/login returned HTTP 200/201; authenticated board list, settings, notifications, chat conversations and taxonomy reads returned HTTP 200. Web home returned HTTP 200 and Upstash returned `PONG`.
- Found the production Places database had no tables and `/ready` plus search returned HTTP 503. Reviewed the five additive Places migrations and applied `0000`–`0004` to the configured Places database. Main database is current at 35/35 migrations and 40 public tables; Places database is current at 5/5 migrations and 9 public tables. Hosted and local Places health/readiness now return HTTP 200.
- Places search currently returns zero entries: the migrated production catalog has no places, cities or categories. No demo data was inserted into production. Publish the reviewed, licensed catalog dataset before relying on local catalog search.
- A live authenticated TomTom suggest request returned HTTP 503, and the live admin catalog health proxy returned 404, indicating the Places internal management/provider routes are not registered. The local Places environment explicitly has TomTom disabled and its terms/billing attestations false; the supplied production file had the API key but lacked the shared internal key, provider caps, enable/attestation flags and selected routes. A new strong `PLACES_API_INTERNAL_KEY` is now in ignored root `.env.prod` and GitHub's `production-server` secrets. No paid TomTom request was made. The workspace has no Render CLI/API credential, so set that same key on both Render services and verify every provider gate before enabling TomTom.
- The production `RESEND_API_KEY` in the local production environment returned HTTP 401 from Resend's domains API. No email was sent; the rejected key was removed from GitHub. Replace it with a valid Resend key and verify the sender domain before testing delivery to the developer address.
- Added server configuration to the GitHub `production-server` environment and synchronized the safe API/web origins to repository Actions variables and compatibility secrets used by existing client workflows. Server secrets are not injected into client builds. Render runtime variables still require separate configuration because current GitHub workflows do not deploy backend or Places services.
- Verification passed: backend lint/build, 29 unit suites (163 tests), 7 e2e suites (44 tests), Places build and 34 tests, web type generation/typecheck/production build, mobile native dependency check, and 22 mobile PDF/canvas/API/notification/select tests. Device runtime acceptance was not performed.

## 2026-12-16 - TomTom search fallback and production web recovery

- Connected web and mobile place/city discovery to the provider-neutral Places suggest endpoint as a second step after the first-party catalog. A zero-result local search now attempts TomTom when the server has selected and enabled it. Provider results remain temporary in client memory, carry source attribution and provider identity, and are excluded from persisted React Query data. Board saves retain the user-selected place snapshot and attribution; durable commercial provider-reference resolution remains open. City responses retain locality, region and country.
- Added missing TomTom locality normalization and regression coverage. Places API build and all 34 provider tests passed; backend lint/build and all 29 unit suites (163 tests) plus 7 HTTP suites (44 tests) passed. Mobile TypeScript, native dependency preflight and API tests passed. Web TypeScript, targeted ESLint and production build passed.
- Investigated `https://outscout-three.vercel.app/`: its deployed response had a server-render error digest and CSP allowing `localhost:4000`, showing that the Vercel build did not receive `NEXT_PUBLIC_API_URL`. Added a production API origin fallback, aligned the production CSP default, and caught temporary Explore API failures so they render a recoverable state instead of aborting the Server Component response. Added `web/app/favicon.ico` from the approved brand asset. Local production-mode smoke returned HTTP 200 for `/` and `/favicon.ico`; the home response had no React error digest.
- The running Vercel deployment still needs a rebuild from this source revision and should have `NEXT_PUBLIC_API_URL=https://outscout-api-server.onrender.com` configured explicitly. Its current edge-cached response cannot change until redeploy. Live TomTom results likewise remain blocked until the deployed Places service has current provider routes, the shared internal key and operator-confirmed terms/billing gates/caps; no paid live TomTom query was made in this pass.
- Final live recheck: Main API `/health` and Places API `/health` returned HTTP 200. Vercel still returns HTTP 200 with the old React error digest and localhost CSP; `/favicon.ico` remains HTTP 404. The Vercel CLI is unavailable in this workspace, so production publication is pending a source deployment.

## 2026-12-18 - Animated Create menu, place experiences and motion/theme pass

- Added persisted place experiences (`experiences`, `experience_media`, audience/status enums, migration `0035_dark_rachel_grey.sql`) with cursor feed, optional-auth reads, author edit/delete, idempotent publish, private media streaming, blocked/private/follower visibility checks, EXIF/GPS metadata stripping and abandoned-upload cleanup. Migration applied to the configured database and verified; live local API returned 200 for `/experiences`.
- Added mobile Share Experience composer (place picker, caption/photo upload with progress and retry, audience next to Post, preview, scoped draft, confirmation before discard), Experiences feed/detail screens, Home and own Profile sections, ExperienceCard with gallery/edit/delete, and Place Detail “Add to Board”/“Share Experience” entry points.
- Rewrote the mobile Create tab as an interruptible in-place upward menu over the mounted route: fixed tab row, rotated plus/X, staggered rows, outside/Back/Escape dismissal, and guarded navigation to themed board creation or the composer.
- Added shared motion tokens and a measured card-to-detail hero overlay for place cards, neutral black/white/gray mobile and shared theme tokens (orange removed from primary controls), experience loading skeletons, and board picker search/day/duplicate/success states.
- Checks passed: backend build and new metadata-stripping tests plus existing 29 unit suites (163 tests); mobile TypeScript and lint; web production build. Mobile runtime/device acceptance remains owner-only and was not run.

## 2026-12-18 - Unified mobile auth, username setup and Android API URL shortcut

- Combined mobile sign-in and registration into one mode-switching auth screen (`sign-in.tsx`); `/sign-up` redirects into register mode. Login opens the app directly.
- Added `users.username` (unique, nullable during setup, migration `0036_harsh_loners.sql`) and returned it on `AuthUser`. Existing accounts were backfilled during migration. New registrations and new Google accounts land on the animated username setup screen, then complete setup and enter the app.
- Added an always-visible Android top-left API URL button mounted at the root, in debug and release builds. It opens a sheet with the same runtime URL override, save, reset and validation behavior as Settings.
- Checks passed: backend build and tests (30 unit suites, 166 tests; 7 e2e suites, 44 tests); mobile TypeScript, lint and Android export. Migration `0036` applied to the configured database (37 migrations; all 37 users have usernames). Device UI and gesture behavior remains owner-verified only.

## 2026-12-18 - Mobile auth, discovery and notification recovery follow-up

- Consolidated login and registration into one mobile form with an explicit mode switch. Registration asks for the unique username, keeps older clients compatible, and persists that username during account creation. The API URL shortcut is limited to the sign-in screen.
- Fixed TomTom Suggest to request only fields supported by the current API. Suggest does not include coordinates; mobile now keeps coordinate-free suggestions visible, automatically uses provider fallback for any text search with no catalog matches, and resolves Details when saving a selected place. A direct production TomTom request using the configured key returned five results. The deployed Places/Main API proxy was still returning HTTP 503 before this source revision is deployed, so end-to-end production discovery remains pending deployment and retest. See [Places Provider Research](PLACES-PROVIDER-RESEARCH.md) and [Render Deployment](RENDER_DEPLOYMENT.md).
- Removed the Home Experiences strip and the experience palette from the first board creation step. Replaced the Home filter picker with a compact list-based sheet. Centralized empty-state visuals use a larger accent outline icon without a colored background tile.
- Replaced FlashList on the short notifications inbox with built-in FlatList, sanitized incomplete legacy actor projections, and added consistent empty/error retry states to address the notification route crash. No package was added.
- Regression verification before this follow-up passed Places API build and 34 tests; backend build, 30 unit suites (168 tests) and 7 HTTP suites (44 tests); mobile TypeScript, Expo lint (0 errors, existing warnings), notification tests (4) and API transport tests (6). The notification-list change is being rechecked with mobile lint and TypeScript. No emulator, simulator or device was started; mobile runtime acceptance remains owner-verified.
- Documentation and source now distinguish provider-direct availability from the not-yet-redeployed production proxy. Existing account records and the standard board editor remain compatible.

## 2026-12-19 - Remove unused mobile dependencies

- Removed unused mobile direct dependencies: `@gorhom/bottom-sheet`, `@shopify/react-native-skia`, `react-native-reanimated-carousel`, `expo-device`, `expo-linking`, `i18next`, `react-i18next`, `nativewind`, `react-native-ease` and the unused direct `zod` declaration. Removed the Skia build approval entry as well.
- Regenerated the mobile pnpm lockfile offline; Expo-linking and Zod remain only where other tooling/runtime packages require them. Kept `expo-system-ui`, web platform packages and Expo navigation dependencies because they support app configuration or platform/runtime behavior.
- No app build or runtime tests were run, per request. Binary size reduction has not been measured.

## 2026-12-19 - Native Google sign-in

- Replaced the mobile browser OAuth prompt with native Android Credential Manager and iOS Google Sign-In through Expo's `react-native-nitro-google-signin` integration. The app exchanges the returned Google ID token through the existing API endpoint; web keeps its browser OAuth flow.
- Added the Expo config plugin and build-time iOS URL scheme derivation. Updated Android and iOS GitHub workflows to provide the iOS client ID during prebuild and removed the unused Android client ID environment variable.
- Native sign-in needs a new Android/iOS build because the integration adds native code. No local app build or device test was run; owner verification with the configured Google clients and signing SHA-1s remains required.

## 2026-12-20 - Mobile Appearance and Manage profile redesign

- Redesigned the mobile Appearance panel (warm page, white cards, theme previews, currency list, haptic/reduce-motion switches) and added a persisted reduce-motion preference combined with the OS setting through a shared hook. Added a lighter accent token (`#F07859` light, `#F58E72` dark) for selected states and switches.
- Redesigned the mobile Manage profile editor to match the mockup: fort banner fallback (`board-cover.webp`) when no banner is set, avatar and banner pickers, display name, live username availability, home base, bio counter, interest chips, private-profile switch and sticky Discard/Save changes footer. Public profile masthead uses the same non-black banner fallback.
- Added `users.home_base` (migration `0037_public_sister_grimm.sql`, applied to the configured database), profile updates for `homeBase`/`onboardingInterests`, `GET /users/username-available`, and `AuthUser` exposure of the new fields.
- Checks passed: backend lint, build and tests (30 unit suites, 168 tests; 7 e2e suites, 44 tests); mobile TypeScript and targeted lint. Device UI remains unverified and owner-tested.

## 2026-12-20 - Mobile Password & security panel

- Added the mobile Password & security screen: protected header pill, account summary with password-change time, email reset-password action, two-factor row, active device list with per-device revoke and this-device marker, sign out row, delete-account card and bottom sheet, and version line. The two-factor toggle stays off and disabled because authenticator-app sign-in is not implemented yet.
- Extended the backend for sessions: migration `0038_brave_adam_warlock.sql` (applied to the configured database) adds `users.password_changed_at` plus `refresh_tokens.device_name`, `platform` and `last_used_at`. Access tokens carry the session id. Added `GET /auth/sessions` and `DELETE /auth/sessions/:id`; sign-in requests send device name/platform. Google-only accounts can now request a reset link to set a password.
- Reviewed the Appearance, Manage profile and Password & security screens together: added bottom tab inset to settings scroll/footer padding, moved new placeholders/copy into `shared/index.ts`, reset stale username-check state on Discard, and made sign-out navigate even when the logout request fails.
- Checks: backend lint, build and tests (30 unit suites, 168 tests; 7 e2e suites, 44 tests); mobile TypeScript and targeted ESLint. Device UI remains unverified and owner-tested.

## 2026-12-20 - Icon-only launch splash

- Replaced the horizontal logo and app name in both the native splash configuration and animated launch overlay with the existing light/dark icon-only splash assets. Both use a centered 160px square frame and contain sizing to avoid cropping.
- Verified the resolved Expo splash configuration and image paths, linted the overlay component, and checked the diff for whitespace errors. No local app build or device test was run. The native splash requires a new app build; device appearance remains pending owner verification.

## 2026-12-20 - Metro dependency cache recovery

- Investigated the Android `zustand` resolution failure from `onboarding-store.ts`. Zustand 5.0.15 remains a direct dependency in both the manifest and lockfile; its installed pnpm link and exported `create` function resolve correctly from the importing file.
- Verified that Metro's Android resolver resolves this exact import using a freshly indexed dependency map, without bundling the app. Added `pnpm start:clear` in `mobile/` to restart Expo with its cache reset after dependency changes. Stop the existing Metro process before running it; the live process retains its own dependency map.
- No package replacement, local app build, or device test was performed. See [Expo's Windows cache recovery guidance](https://docs.expo.dev/troubleshooting/clear-cache-windows/) (checked 2026-12-20).

## 2026-12-20 - One-step scoutboard creation and onboarding selection accent

- Changed selected onboarding plan and interest cards to use Outscout terracotta (`#ED5E39`) with charcoal foreground for readable contrast.
- Simplified mobile board creation to one screen: choose an experience, then enter a title under “Give your scoutboard a name”. Removed the activity-preference section and hid the format, location, details and checklist steps for this flow. New boards still create as private standard itinerary boards and open directly in the editor; experience type and title drafts are retained per account.
- Confirmed Zustand 5.0.15 is already a direct dependency in `mobile/package.json` and `mobile/pnpm-lock.yaml`. Added the Android/iOS native dependency preflight checks for the direct declaration, installed package resolution and both Zustand-backed stores, so CI catches missing installation before Gradle/Xcode bundling.
- No native build or device test was run. Static mobile checks are recorded after this change; runtime UI acceptance remains owner-verified.

## 2026-12-20 - Chat list refresh and place browse/detail flow

- Restyled the Chats screen around the supplied layout: a compact header with invitations/new-chat actions, search, All/Board chats/Direct/Unread filters, grouped conversation sections, board cover avatars, experience labels, and a small terracotta unread indicator. Removed the separate polling presence row from this screen.
- Home and Search now show local catalog places before a query and fall back to provider Discover when the local browse returns no places. The fallback uses the user's home base when available. Clicking a transient provider result now opens a place detail route and resolves Details in the same provider session; Add to Board remains available from that screen.
- Reviewed TomTom's current docs: standard Places Search has no photo content or URL. A separate POI Photos service exists but is marked private preview and unavailable under free evaluation or Pay As You Grow. No unlicensed or generated image fallback was added; local catalog photos continue to render normally. Research and links are in [Places Provider Research](PLACES-PROVIDER-RESEARCH.md).
- Provider detail responses are excluded from persisted React Query state, and browse/search provider results retain zero cache lifetime. Mobile TypeScript and targeted ESLint passed; no local native build or device test was run.

## 2026-12-20 - Mobile API error diagnosis and production URL correction

- Set the repository-level `EXPO_PUBLIC_API_URL` GitHub Actions secret to `https://outscout-api-server.onrender.com`, so production Android builds use the production Nest API. The production environment secret endpoint returned 404 because that GitHub environment is not configured; the repository secret is available to the workflow. Existing installs keep their saved Settings → Connection URL until reset to the build default.
- Verified the main API root returns HTTP 200 and the Places API `/health` returns HTTP 200. A single bounded production Places probe with an internal credential returned `404 Route POST:/internal/provider-route/discover not found`; the provider route was unavailable, which the main API maps to 503. This alone does not establish the deployed code version: the current source also omits this route when no commercial adapter passes its activation gates. Check the deployed revision and all provider activation/routing configuration before retrying.
- Started the local API and Places API from their existing `.env` files for read-only checks. The local catalog endpoints returned HTTP 200 with zero items and `/ready` returned ready; the local catalog database currently has no place rows. One authenticated internal TomTom Discover request returned three Jaipur results, so local TomTom configuration and upstream data are working. The app's authenticated Nest proxy was not exercised without an app user session.
- Added client UUID guards so transient provider IDs never call catalog detail/photo endpoints or enter saved experience drafts. The experience create DTO now rejects non-UUID catalog IDs before proxying. Expected 401/403 session failures are diagnostic warnings, while handled request errors no longer invoke React Native's development redbox through `console.error`.
- TomTom Photos remains unavailable from standard Places Search; no fabricated or unentitled imagery is used. No mobile native build or device test was run.

## 2026-12-20 - TomTom fallback, profile redesign and Share experience

- Enabled the local Places API TomTom Suggest/Discover configuration and verified the provider route returns TomTom results. Added web provider fallback and the provider detail page, plus deployment setup notes for Render.
- Redesigned the mobile personal, public and private profiles with a shared summary block, handles, home base, interests, board filters, stacked board cards and inline follow requests. Added a separate `/connections/[id]` screen for followers, following and requests.
- Redesigned Share experience with place chips, a field-note composer, persisted quick highlights (migration `0039_mysterious_the_hood.sql`), photo grid, audience cards, an optional board link, Save draft and Share tip. Raised the Manage profile sticky footer above the floating tab bar.
- Checks: backend lint, build and tests; mobile TypeScript; web TypeScript and production build. Device UI remains unverified and owner-tested.

## 2026-12-20 - Android release preflight fixture repair

- The production workflow's six API transport tests failed during module loading because the Node fixture did not supply the API client's new `./device-info` dependency. Added an explicit device metadata fixture and the logger's `warn` method; unknown imports still fail immediately.
- Added a request-contract regression covering session device metadata on email login, registration and native Google login requests.
- Ran the exact workflow preflight sequence successfully: `pnpm check:native android`, `pnpm test:pdf` (4 passed), `pnpm test:canvas` (2 passed), `pnpm test:api` (7 passed), and `pnpm test:notifications` (4 passed). Targeted ESLint for both changed scripts passed. No app build or device testing was performed locally; signed AAB generation remains a GitHub Actions step.

## 2026-12-21 - TomTom Discover 503 fix

- Root cause of the production 503: Render sets `PLACES_DISCOVERY_PROVIDER`, but the Places API read only `PLACES_DISCOVER_PROVIDER`. Discover was left unset and failed in about 3 ms before calling TomTom. The API now accepts `PLACES_DISCOVERY_PROVIDER` as a legacy alias, rejects conflicting values, logs active provider routing at startup, and logs safe provider failure details such as TomTom HTTP status or timeout.
- Raised the TomTom request timeout from 1.5 seconds to 5 seconds and added a 10-second Main API provider timeout (`PLACES_PROVIDER_TIMEOUT_MS`). Live TomTom Discover took up to about 1.8 seconds, which could exceed the old timeout.
- The Main API now maps an unavailable Places provider route to a provider-unavailable response instead of the generic catalog error.
- Checks: Places API build and 34 tests passed; backend catalog-client test and build passed. A local Places API run with `PLACES_DISCOVER_PROVIDER` unset and `PLACES_DISCOVERY_PROVIDER=tomtom` returned HTTP 200 from both `/internal/provider-route/discover` and `/suggest` with `provider: "tomtom"` and 3 results. Production Render redeploy and recheck remain pending.

## 2026-12-21 - Full-screen Settings and chat filter spacing

- Moved Settings and Diagnostics Logs out of the tab navigator to root stack routes, so the floating tab bar no longer shows on Settings, Manage Profile, Password & Security, Appearance, Notifications, Connection or Logs.
- Updated Settings panel scroll padding and the Manage Profile save footer to use the bottom safe-area inset instead of the tab-bar inset.
- Reduced the Chats filter row vertical padding from 12 to 4 to remove extra space above and below the filter pills.
- Checks: mobile TypeScript and targeted ESLint passed. Device UI remains unverified.

## 2026-12-21 - Google Places primary, Google Maps on Android, caching disabled

- Removed TomTom and OpenTripMap provider code, configuration, routes and tests. Google Places API (New) is the only remote provider in the Places API service; OpenStreetMap remains the fallback for legacy Main API places routes, and `PLACES_PROVIDER` defaults to `google`.
- Disabled Places API caching: the catalog cache is a pass-through, legacy PlacesService no longer caches search/details/photos, photo routes return `no-store`, and zero request caps now use safe defaults.
- Added Google Places `places.photos` and Text Search `nextPageToken` support, fixed the Nearby Search field mask, and added the public provider photo proxy.
- Mobile Home and Search now merge local catalog results with Google Places results, load page tokens on scroll, and map provider photos.
- Removed the confirm-password input from mobile sign-up.
- Replaced the mobile MapLibre map with `react-native-maps` using Google Maps on Android; `GOOGLE_MAPS_API_KEY` (or `EXPO_PUBLIC_GOOGLE_MAPS_API_KEY`) is required for the native build.
- Checks: Places API build and 28 tests passed; live Google suggest, discover (two pages of 20 unique places), nearby and details returned HTTP 200; backend build and targeted places tests passed; mobile TypeScript passed. Google demo keys exclude place photos, so live photo media and native Android map rendering remain unverified.

## 2026-12-21 - Login migration repair, display-name search and username removal

- Fixed email login failing with invalid credentials on the managed database: migration `0038` (`users.password_changed_at`) and `0039` were missing there. Applied `0038` and `0039` to both `backend/.env` and `backend/.env.local`, then verified register and login return 201.
- Replaced the duplicate username identity with one display name (`users.name`). Mobile sign-up asks only for email and password; the API falls back to the email local part when `name` is omitted. Removed the username screen, username fields, username availability route and username validation across backend, shared, web and mobile.
- Chat and traveler search now match display name or email with a partial case-insensitive query and return the email. Added migration `0040` to drop `users.username`; it is applied to local `backend/.env.local` and still needs `NODE_ENV=production pnpm db:migrate` before the code is deployed against the managed database.
- Wired both Android workflows to `secrets.GOOGLE_MAPS_API_KEY` and stored the supplied Google Maps key as the `GOOGLE_MAPS_API_KEY` GitHub secret in `bluehawk1711/travel-board` and `outscoutrip/outscout`.
- Updated API, architecture, deployment, provider and status docs for the single display identity and removed providers.
- Checks: backend lint, build and 168 unit tests passed; mobile TypeScript and 7 API transport tests passed; web TypeScript passed. Mobile runtime and login verification on a device remain owner-run.

## 2026-12-21 - Premium scoutboard detail page and tab bar fix

- Rebuilt the mobile scoutboard detail screen to match the supplied mockup: swipeable top photo slider with a bottom-right image counter, title and description, creator row with collaborator count, orange add/open action and Save button, places/collaborators/Map pills, category filter chips, and premium place cards with category filters, reactions, comment sheet access, saved-place bookmarks and catalog photo strips.
- Updated the detail screen to read `/boards/:id` so it has real descriptions, categories, images, save state and reaction data; kept share, report, edit, cover-credit and comments sheets.
- Fixed the bottom tab bar Home icon shrinking when inactive by using the same filled Home glyph for both states.
- Checks: mobile TypeScript and API transport tests pass; mobile runtime UI remains unverified because emulators and devices are owner-run.

## 2026-12-21 - Premium mobile place detail screen

- Rebuilt the mobile place detail screen (`/catalog?place=`) to match the supplied mockup: full-bleed swipeable photo hero with back, share and bookmark controls plus a bottom-right photo counter; overlapping rounded detail sheet with title, rating/category/city line, address, orange Directions action, Save/Share/Add to Board tiles, and Overview/Reviews/Photos/Nearby tabs.
- Overview shows real opening hours, Google Maps link, About text, nearby category chips, weather and photo credits. Reviews reuses the traveler review composer, Photos shows the catalog gallery, and Nearby lists real catalog places with category filters.
- Checks: mobile TypeScript passes and targeted ESLint passes; device UI remains owner-run and unverified.

