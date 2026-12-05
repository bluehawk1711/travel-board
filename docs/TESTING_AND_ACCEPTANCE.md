# Testing and acceptance

- Backend gates: `pnpm --dir backend lint`, `pnpm --dir backend build`, `pnpm --dir backend test`. HTTP tests use real controllers, pipes and guards with mocked services. Run the live HTTP smoke separately on disposable development data with `pnpm --dir backend test:api`. Its generated report belongs under ignored `tmp/`.
- Web build: `pnpm --dir web build`. Browser acceptance uses Playwright with isolated owner/editor/viewer sessions, seeded real places and a test database. Run at 360, 390, 768, 1024, 1280 and 1440 px with keyboard and reduced motion.
- Run `pnpm --dir web test:e2e` against disposable services with `OUTCASTS_E2E_WEB_URL` and `OUTCASTS_E2E_API_URL`. For a system Chromium, set `OUTCASTS_E2E_CHROMIUM`. The suite creates accounts and boards in the target database. Seed the local catalog before running the Places test. Traces are written to ignored `tmp/playwright`.
- Auth: register, login, profile/avatar, refresh, reset email delivery and logout. Verify provider OAuth, blocked/revoked sessions, and account deletion separately.
- Boards: create a private board with dates, add a day, place and note, edit, drag/reorder, move, and reload. Test canvas create/drag/pan/zoom/edit and persisted geometry. Verify old typed block metadata round-trips.
- Travel workspace: run `pnpm --dir web test:e2e travel-workspace.spec.ts board.spec.ts` against the local app and catalog. The workspace spec covers repeat visits, unscheduling, canvas CAS, preview and applying a schedule, exact expense totals, presentation privacy and PDF output. The collaboration spec covers separate client sessions and reconnect. Use an isolated request context for anonymous checks because registration sets cookies. Sample desktop, narrow and dark-mode visuals and the PDF are written to `tmp/playwright`.
- Trip groups and completion use `pnpm --dir web test:e2e collaboration.spec.ts chat.spec.ts`. The tests exercise group and individual invitations, automatic trip rooms, live votes, role enforcement and editable copies of completed trips. Run application migration 0022 on the local test database first.
- Collaboration: invite an editor, open two sessions, create/reorder and observe the other session. Disconnect/rejoin and compare against authoritative REST. Verify a Viewer is denied writes and a removed member loses private access.
- Discovery: publish then find a board, like/save and open share route. Verify private boards never appear to anonymous users. Copy an item to a specific day without altering the source.
- Verify direct, group and board messages, pagination, two-session live receive, history, reconnect, retries, rejection of new photo sends and denied non-member reads and writes.
- Places: import at least 50 real geolocated rows with attributed working images, test partial and typo matching, geography/category filters and map selection. Disconnect the catalog and reopen the board snapshot.
- Admin: create a city/category, publish and update coordinates for a place, observe cache invalidation and the audit event. Verify non-admin denial.
- Capacitor and Expo device acceptance is handled by the project owner. On the owner's device, verify sign-in, browsing, itinerary editing, place search, messaging, Android Back, safe areas, keyboard behavior and reconnection.

## Mobile testing ownership

The project owner performs all mobile app testing. Agents leave emulators, simulators and physical devices out of their testing workflow. Keep device images, APK downloads and installations out of the agent's local workspace. Record mobile runtime results when the owner reports them.

Mobile workspace acceptance covers fullscreen pan and pinch, long-press card drag, persistent geometry, cross-day moves, calendar changes, keyboard-aware visit and expense sheets, private PDF export and native share. Build Android artifacts through GitHub Actions when authorized.

Use a local or staging environment with explicit provider configuration. Collect test timestamp, build revision and route/device evidence. Measure endpoint server processing separately from internet delay and cold start. Benchmark repeated cached requests and uncached autocomplete under light concurrency with dataset size and percentile distribution recorded. Initial objectives are ~20 ms cached and ~100 ms uncached autocomplete. Record actual Core Web Vitals and device interaction measurements after the relevant features land.

Mark a workflow verified only after its UI, authorization, persistence, empty/loading/error states, responsiveness and repeatable tests are demonstrated. Existing mocked HTTP checks verify controller contracts. They do not establish production service integration.
