# Outscout V1 implementation plan

> **Current state (2026-12-21):** TomTom and OpenTripMap were removed. Google Places API (New) is the only remote paid provider in the Places API service; OpenStreetMap remains the legacy Main API fallback. Catalog and paid-provider caching is disabled; the only Places process cache is the bounded free Wikipedia GeoSearch photo fallback. Android maps use Google Maps through `react-native-maps`; web maps use MapLibre.


Last reviewed 2026-12-21.

## Product decisions

- Keep the NestJS API as the client entry point and the independent Fastify Places API as the catalog/provider boundary. PostgreSQL remains authoritative; Redis is an optional acceleration layer.
- Preserve the existing standard board canvas, ordering, connectors and collaboration. New Standard boards use `ITINERARY`; existing `FREEFORM` boards remain intact, while new Freeform creation stays unavailable.
- Store experience type (`TRIP`, `HANGOUT`, `DATE`, `HIKING`, `NIGHT_OUT`, `CUSTOM`) and activity preferences independently of board type.
- Use the local catalog first. Missing catalog photos can be filled by the free server-side Wikipedia GeoSearch fallback with `Wikipedia · <article>` attribution, source/license links and a bounded 500-entry cache (24 h hits, 10 min misses). Mobile text search merges Google Places API (New) results when the local query has no matches; coordinate-free suggestions are displayed and Details is fetched only when selected. OpenStreetMap remains the legacy fallback. TomTom and OpenTripMap were removed. Google Places remains subject to credentials, account terms, display/retention rules, caps and billing limits.
- New accounts default to private visibility; existing accounts keep their current public setting when migration `0030` is applied. Owners can switch visibility in Settings. A public profile never makes a board public by itself.
- Preserve the live three-role model: Owner is displayed as Admin, Editor as Member and Viewer as Viewer. Existing Nest service checks keep completion, deletion and member administration Admin-only. Add capability overrides incrementally without changing role defaults; only the owner may transfer ownership or permanently delete a board.
- The Expo Scoutboard map uses List/Map modes with orange teardrop numbered pins, locate, Drive, editor search/add-place and pin details. Ordered rows and overview place cards show great-circle distance from the previous stop (schematic, not an OSRM road distance). Catalog place detail uses a photo hero, overlapping detail sheet and Overview/Reviews/Photos/Nearby tabs. The Create menu and experience composer heading say “Share your experience”.

## Delivery sequence

1. Audit current code, local changes, schemas, runtime configuration and existing feature evidence. Record measured baselines before optimization.
2. Additive app changes include experience metadata, `editBoardContent`, board productivity tools, social privacy, saved places, onboarding preferences, local plan times, per-member notification settings and removal of the duplicate username field. App migrations through `0040` are applied locally (production is at `0039`; apply `0040` before deploying the username-removal code). Staging application and acceptance remain.
3. Places provider integration. Preserve the local catalog first and provider-independent normalized contract. Google Places API (New) is the only remote paid provider; TomTom and OpenTripMap were removed and OpenStreetMap remains the legacy fallback. A capability-aware registry and per-operation server-selected route exist. Wikimedia photo enrichment uses the free `en.wikipedia.org` GeoSearch endpoint server-side with attribution and failure isolation. Production proxy retest and durable commercial provider-reference persistence/relinking remain outstanding. Do not switch a live search session across providers.
4. Provider-specific cache policy and spend protection. Unknown provider policies bypass every cache. Places API catalog and paid-provider caching remain disabled; only the free Wikipedia GeoSearch fallback has a bounded process cache. Enable paid providers only after quotas and concurrent usage limits are enforceable.
5. Experience-aware creation and lightweight board overview. Web board creation uses experience, format, location, details and optional checklist. New plans open the editor; existing plans open the overview with a separate editor action, and the overview now shows ordered straight-line distances between places. Expo's experience composer says “Share your experience”, and its Scoutboard map/list and catalog place detail use the redesigned layouts. The projection and redesigns are implemented and static checks pass; owner browser/device acceptance remains.
6. Board productivity tools: shared/private checklist API and web/Expo UI, announcements and notes are implemented. The first content-edit permission override is enforced on existing REST writes; additional permission capabilities require explicit service guards before rollout.
7. Progressive place details, contextual recommendations, chat polish, privacy-aware profiles, follow requests, user blocking/reporting, saved places and safe public-board duplication are implemented in source. Remaining work is acceptance against an applied migration and owner-run device checks.
8. Profile measured performance, fix bottlenecks, run production-like builds and stage rollout. Mobile runtime acceptance remains owner-run; agents do not use devices.

## Completion gates

- Additive migrations retain current board and user data; verify against representative existing `ITINERARY` and `FREEFORM` records.
- Every public operation has server-side validation, authorization, privacy-safe serialization, loading/error handling and persistence.
- Automated provider tests use mocks by default. Live paid-provider checks require explicit credentials, contract/account validation and configured limits.
- Report actual build/test/benchmark output. Never represent local PGlite or development timings as production performance.

## Current slice

The 2026-12-21 slice renamed the Create-menu/composer heading to “Share your experience”, rebuilt the mobile catalog place detail screen, redesigned the Scoutboard map/list with orange teardrop numbered pins and ordered straight-line distances (also shown on overview place cards), and added the free server-side Wikipedia GeoSearch photo fallback in `places-api` with attribution and a bounded cache. Places API build and 32 tests passed; mobile TypeScript and targeted ESLint passed. The earlier 2026-12-12 slice integrated PanelUI into Expo creation, profiles, editor, itinerary and shared request states. See the design component mapping and implementation evidence. [Design system](DESIGN_SYSTEM.md) · [V1 implementation status](V1-IMPLEMENTATION-STATUS.md)

App migrations through `0040` (production at `0039`) and Places migrations through `0004` are applied locally. The optional server-routed commercial providers stay disabled pending operator review. Remaining implementation includes additional permission capabilities and provider-reference/display integration after provider terms and credentials are confirmed. Release acceptance includes staged migrations, browser workflows, performance measurement, a live hosted Wikipedia fallback smoke and owner-run mobile checks.

Native haptics use one preference-aware helper and a device-local Settings control. Notification sound configuration uses the platform default Android channel without a missing custom resource; static payload and routing checks pass, with physical-device behavior reserved for owner acceptance. Agents do not start emulators or devices.
