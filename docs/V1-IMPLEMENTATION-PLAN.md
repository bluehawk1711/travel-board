# Outscout V1 implementation plan

Last reviewed 2026-12-12.

## Product decisions

- Keep the NestJS API as the client entry point and the independent Fastify Places API as the catalog/provider boundary. PostgreSQL remains authoritative; Redis is an optional acceleration layer.
- Preserve the existing standard board canvas, ordering, connectors and collaboration. New Standard boards use `ITINERARY`; existing `FREEFORM` boards remain intact, while new Freeform creation stays unavailable.
- Store experience type (`TRIP`, `HANGOUT`, `DATE`, `HIKING`, `NIGHT_OUT`, `CUSTOM`) and activity preferences independently of board type.
- Use the local catalog first. Mobile text search uses TomTom Suggest through the provider-neutral server route when the local query has no matches; coordinate-free suggestions are displayed and Details is fetched only when selected for a board. TomTom and Google adapters remain subject to credentials, account entitlements, terms, display/retention rules, four application caps and provider billing limits. The current deployed proxy still needs the corrected source revision before live proxy verification. Google remains excluded from MapLibre and board saves until its display and reference contract is reviewed.
- New accounts default to private visibility; existing accounts keep their current public setting when migration `0030` is applied. Owners can switch visibility in Settings. A public profile never makes a board public by itself.
- Preserve the live three-role model: Owner is displayed as Admin, Editor as Member and Viewer as Viewer. Existing Nest service checks keep completion, deletion and member administration Admin-only. Add capability overrides incrementally without changing role defaults; only the owner may transfer ownership or permanently delete a board.

## Delivery sequence

1. Audit current code, local changes, schemas, runtime configuration and existing feature evidence. Record measured baselines before optimization.
2. Additive app changes include experience metadata, `editBoardContent`, board productivity tools, social privacy, saved places, onboarding preferences, local plan times and per-member notification settings. App migrations through `0034` are applied to local loopback `outscout_app`. Staging application and acceptance remain.
3. Places provider integration. Preserve the local catalog first and provider-independent normalized contract. TomTom Suggest/Discover/Details and Google Places New Autocomplete/Text/Nearby/Details are behind server configuration. A capability-aware registry and per-operation server-selected route exist; mobile text-search fallback and TomTom Details-on-save are implemented. Production proxy retest and durable commercial provider-reference persistence/relinking remain outstanding. Do not switch a live search session across providers.
4. Provider-specific cache policy and spend protection. Unknown provider policies bypass every cache. Enable paid providers only after quotas and concurrent usage limits are enforceable.
5. Experience-aware creation and lightweight board overview. Expo creation uses experience, format, location, details and optional checklist with account-scoped draft recovery. Web uses experience, details and optional checklist. New plans open the editor. Existing plans open the overview with a separate editor action. The projection is implemented and static checks pass; owner browser/device acceptance remains.
6. Board productivity tools: shared/private checklist API and web/Expo UI, announcements and notes are implemented. The first content-edit permission override is enforced on existing REST writes; additional permission capabilities require explicit service guards before rollout.
7. Progressive place details, contextual recommendations, chat polish, privacy-aware profiles, follow requests, user blocking/reporting, saved places and safe public-board duplication are implemented in source. Remaining work is acceptance against an applied migration and owner-run device checks.
8. Profile measured performance, fix bottlenecks, run production-like builds and stage rollout. Mobile runtime acceptance remains owner-run; agents do not use devices.

## Completion gates

- Additive migrations retain current board and user data; verify against representative existing `ITINERARY` and `FREEFORM` records.
- Every public operation has server-side validation, authorization, privacy-safe serialization, loading/error handling and persistence.
- Automated provider tests use mocks by default. Live paid-provider checks require explicit credentials, contract/account validation and configured limits.
- Report actual build/test/benchmark output. Never represent local PGlite or development timings as production performance.

## Current slice

The 2026-12-12 slice integrated PanelUI into Expo creation, profiles, editor, itinerary and shared request states. The editor starts with a compact header and keeps the cover on the overview. Web and Expo support local start and end times, including overnight plans across two dates. See the design component mapping and implementation evidence. [Design system](DESIGN_SYSTEM.md) · [V1 implementation status](V1-IMPLEMENTATION-STATUS.md)

App migrations through `0034` and Places migrations through `0004` are applied locally. The optional server-routed commercial providers stay disabled pending operator review. Remaining implementation includes additional permission capabilities and provider-reference/display integration after provider terms and credentials are confirmed. Release acceptance includes staged migrations, browser workflows, performance measurement and owner-run mobile checks.

Native haptics use one preference-aware helper and a device-local Settings control. Notification sound configuration uses the platform default Android channel without a missing custom resource; static payload and routing checks pass, with physical-device behavior reserved for owner acceptance. Agents do not start emulators or devices.
