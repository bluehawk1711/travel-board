# Mobile App Completion Plan

## Product finish plan

The Stitch Terra Nova references establish the shared parchment surfaces, terracotta
actions and photo-forward trip cards. The itinerary reference adds day navigation,
a focused timeline, and persistent editing tools. Mobile remains the editor, with
the web app serving board detail and a new desktop-friendly operations console.

1. Unify web and mobile color roles through the shared theme and check contrast on
   primary controls. Use each platform's existing components and typography.
2. Improve the mobile editing workspace around day selection, stop discovery and
   bulk edits. Preserve the existing canvas, bookings, budgets, checklists, chat
   and permission rules. Validate real trips on iOS and Android.
3. Deliver an authenticated operations console with live totals, searchable
   account and board catalogs, and a persistent board report queue. Allow
   signed-in users to report public boards from web and mobile. Restrict
   decisions to authorized staff and store the outcome, reviewer, time and note.
4. Verify build, lint and tests across clients and API. Exercise authenticated
   editor and admin scenarios with seeded data before release.

The mobile itinerary workspace, shared theme, admin directories and report
workflow are implemented. Release verification includes an iOS and Android
device pass for drag-and-drop, bulk actions and the report sheet. Apply
`0010_board_reports` and `0011_admin_controls` in the release database and set
`ADMIN_USER_IDS` to deployment administrator UUIDs before opening the console.

The admin overview includes time series and board visibility breakdowns.
Management controls cover public comment removal, board metadata and privacy,
profile metadata, refresh-session revocation, suspension, restoration, account
deletion, collaborator management and report review. Deployment administrators
can manage delegated staff from the accounts directory. The console records
administrative mutations in a persistent audit history.

**Goal:** Bring the Expo (React Native) mobile client (`mobile/`) from its current partial state to full coverage of the app's MVP + "Should"-priority features from `features.md`, reusing the existing single NestJS API and the shared Socket.IO gateway.

**Status:** Draft · **Target:** `mobile/` only (backend dependencies called out explicitly).

> **Editor v2:** the board editor's next iteration (Itinerary cards + freeform Canvas, trip-room chat/reactions, Wanderlog block parity) is planned in [`EDITOR_V2_PLAN.md`](EDITOR_V2_PLAN.md) and supersedes §4 of this document.

---

## 0. Current State (verified by code reading)

Auth: email/password register, login, forgot/reset work; tokens stored in `expo-secure-store` (web in-memory). No global auth state, no route guard, no Google OAuth, no `/auth/logout` call.
Boards: list (My Boards), create (title/destination/description/visibility only), detail view with cover, sections, items, members modal, like/save.
Missing: cover upload on create, board edit screen, board dates/boardType, section edit/delete/reorder, item types (place/image/restaurant/hotel/activity), item edit, drag reorder, map view.
Discovery: explore feed, following (buggy: calls `/explore?sort=newest` instead of `/explore/following`), search users only.
Chat: conversation list + 1:1 DM view with realtime via Socket.IO.
Places: none client-side yet (backend `GET /places/search` exists).

### Key mismatches / bugs to fix

> **Status 2026-10-22: all six below are already resolved** in `HEAD` (fixed by `3f87846`, `cd02df6`,
> `185f234`, `3ff6252`, which landed after this section was written). Re-verified by code reading +
> quality gates (`mobile` `tsc --noEmit`, backend `pnpm lint`/`build`/`test` — all green).
> The state paragraphs above also predate those commits (auth store + route guards, Google button,
> board edit screen, client-side place search all exist now).

1. ✅ `chat:join`/`chat:leave`/`chat:message` — no longer present; `mobile/src/app/chat/[id].tsx` emits `conversation:join`, `message:read`, `message:typing` and listens `message:new`/`user:typing`, matching `backend/src/chat/chat.gateway.ts`; sends go through `POST /chat/conversations/:id/messages`, whose controller calls `chatGateway.broadcastMessage()`.
2. ✅ `api.createItem` now posts `/boards/:boardId/items` with `{ type, sectionId, … }` (`mobile/src/lib/api.ts:417`); both callers (`item-form-modal.tsx`, `explore.tsx:127`) pass `type`. `updateItem` path matches `@Patch('items/:itemId')`.
3. ✅ `following.tsx` uses `api.getFollowingFeed()` → `GET /explore/following` (`mobile/src/lib/api.ts:268`), matching `discovery` `@Get('following')`.
4. ✅ Create-board entry points exist: center `CreateItem` FAB in `components/bottom-tab-bar.tsx:213`, the `SharedBoardsPromo` tile on home (`(tabs)/index.tsx:74`), and the "New Board" tile on profile.
5. ✅ Settings sign-out → `useAuthStore.signOut()` → `api.logout()` → `POST /auth/logout` with `{ refreshToken }` (`mobile/src/lib/auth-store.ts:73`, `api.ts:246`); backend `AuthController.logout` accepts the body token (or cookie).
6. ✅ `ConversationSummary.unreadCount?: number` is typed in `mobile/src/lib/types.ts:142` and consumed in `(tabs)/chat/index.tsx:134`.

---

## 1. Scope & Decisions

**In scope (ship):**
- Auth completion + Google OAuth.
- Full board editor (create/edit, sections, items, cover image, dates, drag reorder).
- Places search → add place/restaurant/hotel/activity items; optional map view.
- Discovery: board search, fixed following feed, saved boards.
- Comments on boards.
- Chat polish: correct socket events, unread badges, typing indicators, read on open.
- Realtime: reconnect, optimistic updates.
- Standard UI plumbing: error/toast, auth gate, web parity fixes.

**Deferred (post-MVP, per `plan.md`):** AI trip builder, ads/premium, push notifications, offline-first (TanStack persist is installed but not wired), PDF export, budget tracking, CRDT conflict resolution (last-write-wins is acceptable).

### Decision log
| Decision | Choice | Rationale |
|---|---|---|
| Auth state | Zustand `useAuth` store + expo router redirect on `initializing` | Project already depends on Zustand; `expo-router` typedRoutes; lighter than React Context boilerplate. |
| Google OAuth | `expo-google-auth-session` (offline access) → POST `/auth/google/mobile` (backend new) with `id_token` | Backend's existing OAuth redirect flow is web-only; mobile needs a token-exchange endpoint. |
| Saved boards | New backend `GET /boards/saved` (mobile cannot compute without DB) | No saved-boards endpoint exists today. |
| Drag reorder | `react-native-draggable-flatlist` (already in `package.json`) | Native, installed, supports sections + items. |
| Map view | `react-native-maps` (already in `package.json`) | Installed; read-only map of board place items. |
| Socket client | Single shared singleton; `conversation:join` for chat, `board:join` for boards; add reconnect + ack handling | Matches the single shared Socket.IO server the backend mounts. |
| Errors | `ApiError` already exists; add a small `toast` hook/component for surface-level feedback | Keeps inline "silent" catches from masking failures. |

---

## 2. Foundation (no user-visible feature)

- **`src/lib/auth.ts`** (new): `useAuth` Zustand store — `accessToken`, `user`, `status: 'loading'|'authenticated'|'unauthenticated'`, with `hydrate()` on app start (uses existing `getAccessToken`/`saveTokens`/`clearTokens`). Exposes `signIn`, `signOut` (calls `api.logout` then clears).
  - Wire into `src/app/_layout.tsx`: call `auth.hydrate()` on mount; redirect to `/(auth)/sign-in` until resolved.
  - `src/app/(tabs)/_layout.tsx` or a wrapper guards tabs → redirect to auth if unauthenticated.
- **API client hardening** (`src/lib/api.ts`):
  - Add `logout()`, `updateBoard()`, `updateSection()`, `deleteSection()`, `updateItem()`, `reorderItems()`, `reorderSections()`, `createDirectConversation` (exists), `searchPlaces` (`GET /places/search`), `getPresence` (`GET /chat/presence?userIds=`), `listComments` (`GET /boards/:boardId/comments`), `addComment`, `deleteComment`, `getSavedBoards` (backend new), `getMessages` with cursor param (already supports).
  - Fix `createItem` to send `{ type, sectionId, title, description, imageUrl, url, placeId, date }` and fix `updateItem` path (backend `@Patch('items/:itemId')` — drop the unused `:sectionId` from the mobile path or keep for typing only).
- **Socket client** (`src/lib/socket.ts`):
  - Rename chat events: emit `conversation:join`, listen `message:new`; emit `message:send` optionally.
  - Add `reconnection` config + exponential backoff; emit a heartbeat `ping` every 30s to refresh socket presence TTL.
  - Keep `board:*` events as-is (they already match `BoardsGateway`).
- **Toast/error component** (`src/components/ui/toast.tsx` + `src/hooks/use-toast.ts`): small overlay used by screens instead of silent catches.
- **Env:** ensure `mobile/.env` sets `EXPO_PUBLIC_API_URL` for device builds; document `.env.example` is sufficient.

Backend dependencies (Phase 0):
- Add `POST /auth/logout` client behavior — endpoint exists (`backend/src/auth/auth.controller.ts:75`); just call it.
- Add `GET /boards/saved` (returns `MyBoard[]`) in `BoardsController` + `BoardsService` reading `board_saves`.

---

## 3. Auth Completion

- **Google OAuth screen** (`src/app/(auth)/google-button.tsx` + add to `sign-in.tsx`/`sign-up.tsx`):
  - Use `expo-google-auth-session` with `responseType: 'id_token'` (or `access_token` if backend needs profiles). Capture `id_token`.
  - POST to `/auth/google/mobile` (backend new) with `{ idToken }`; save tokens via `useAuth`.
- **Backend:** `GET /auth/google` is redirect-based and web-only. Add `@Public() @Post('google/mobile')` in `AuthController` that verifies the Google `id_token` (via Google certs / `oauth2tokeninfo`), finds-or-creates the user, issues JWT pair. Flagged as backend task.
- **Logout** on `Settings` → `useAuth.signOut()`.

Files: `src/app/(auth)/sign-in.tsx`, `src/app/(auth)/sign-up.tsx`, new `src/app/(auth)/google-button.tsx`; backend `auth.controller.ts` + `auth.service.ts`.

---

## 4. Boards — Full Editor

### 4.1 Create / Edit board
- Extend `api.createBoard`/`updateBoard` payloads: `boardType`, `startDate`, `endDate`, `coverImageUrl`.
- New screen `src/app/board/edit.tsx` (or mode param on `create.tsx`).
- Cover upload: reuse `expo-image-picker` + `api.uploadImage` before submit; preview thumbnail.
- Date pickers: use `react-day-picker` web pattern? On mobile use native `DateTimePicker` (add `@react-native-community/datetimepicker` if not present — check deps; it's **not** in package.json, so add it).
- Visibility toggle + boardType selector (Itinerary vs Freeform).
- "Edit" button on `board/[id].tsx` header when `canEdit`, navigating here; invalidate `['board', id]` and socket `board:updated` will refetch.

Files: `src/app/board/create.tsx`, new `src/app/board/edit.tsx`, `src/lib/api.ts`, `src/lib/board-types.ts` (add `startDate/endDate/boardType` to `BoardDetail` if missing — currently missing).

### 4.2 Sections
- Add rename (edit icon on section header) → `api.updateSection`.
- Add delete (confirm alert) → `api.deleteSection`; socket `section:removed`.
- Reorder sections via `react-native-draggable-flatlist` → `api.reorderSections` on drag end with `orderedSectionIds`.
- The `BoardChangeEvent`/`applyBoardChange` already supports `sections:reordered` (add the case if missing — it's not in the switch; need to add it).

Files: `src/app/board/[id].tsx`, `src/lib/board-types.ts`.

### 4.3 Items
- Fix `createItem` payload (see §2 bugs). Add an item-type picker (PLACE/IMAGE/NOTE/LINK/RESTAURANT/HOTEL/ACTIVITY).
- **Place items:** integrate `api.searchPlaces` in the add-item flow; selecting a place sets `placeId` + `title`, and the backend item gets a `placeId`. Map the `PlaceResult.photoName` to a photo via `/places/photo` if exposed (backend doesn't expose a photo endpoint yet — add optional backend `GET /places/photo?photoName=...` or mark as future).
- **Image items:** image picker + `api.uploadImage`.
- **Date per item:** `DateTimePicker` for itinerary items.
- **Edit item:** small modal reusing `AddItemModal` inputs pre-filled, calling `api.updateItem`.
- **Delete item:** already present (silent) — surface errors via toast.
- **Drag reorder items within a section:** `react-native-draggable-flatlist`, on end → `api.reorderItems({ sectionId, orderedItemIds })`; optimistic via `applyBoardChange` local.
- **Move item between sections:** done — cross-day drag (`PATCH /boards/items/:itemId/move`) and bulk move/copy of many stops (`PATCH /boards/:id/items/batch`) with a select mode in the itinerary editor.

Files: `src/app/board/[id].tsx`, `src/lib/api.ts`, new `src/components/place-search.tsx`, `src/components/item-form.tsx`, `src/components/section-edit.tsx`.

### 4.4 Board detail polish
- Add a "Map" button when the board has place items with coordinates → `src/app/board/[id]/map.tsx`.
- Comments section: list (paginated), add, delete; subscribe to backend comment broadcasts if/when added (currently comments have no socket; REST-only is acceptable for MVP).

Files: new `src/app/board/[id]/map.tsx`, `src/app/board/[id]/comments.tsx` (or modal), `src/lib/api.ts`.

---

## 5. Discovery & Social

- **Explore search bar:** add a search field that refetches `api.getExplore(sort, limit, offset, q)`.
- **Following feed fix:** replace `api.getExplore('newest')` with a new `api.getFollowingFeed(limit, offset)` → `GET /explore/following`.
- **Saved boards:** add a "Saved" tab (filter) on `src/app/(tabs)/index.tsx` or a dedicated `src/app/(tabs)/saved.tsx` tab calling `GET /boards/saved`.
- **User search** already exists; keep.
- **Comments** API exists (`backend/src/comments/comments.controller.ts`); mobile client added in §4.4.
- **Share sheet** for board link: optional; use `expo-sharing` — defer unless trivial.

Backend: `GET /boards/saved` (BoardsController/BoardsService) + `GET /explore/following` route name already exists on controller.

---

## 6. Chat — Realtime Fix & Polish

- Fix socket events in `socket.ts` + `chat/[id].tsx`: emit `conversation:join`, listen `message:new`.
- Show `unreadCount` badge in conversation list.
- On opening a chat, emit `message:read` (socket) or call `POST /chat/conversations/:id/read`.
- Typing indicator: emit `message:typing` when input non-empty (debounced) and render "X is typing" from `user:typing`.
- Keep REST send as fallback (already does).
- Group DM creation UI: optional (skip for MVP; 1:1 DM from profile works).

Files: `src/lib/socket.ts`, `src/app/chat/[id].tsx`, `src/app/(tabs)/chat/index.tsx`, `src/lib/types.ts` (add `unreadCount` to conversation type).

---

## 7. Realtime Notes (Boards)

The existing `board/[id].tsx` realtime wiring is mostly correct. Ensure:
- Cleanup on `board:leave` when navigating away (already does).
- Optimistic local `applyBoardChange` for own mutations (e.g. create item → apply `item:created` immediately before refetch) to reduce flicker.
- Add `sections:reordered` handling in `applyBoardChange` (`board-types.ts`).

---

## 8. Validation & Quality Gates

- `pnpm lint` (`expo lint`) in `mobile/`.
- `pnpm build` (or `eas build --platform all` if EAS configured) for type-check; ensure `typedRoutes` satisfied (route names must match file names — new routes added must compile).
- Run `expo start` + Expo Go on iOS + Android simulators/emulators; smoke test auth → create board → add sections/items → realtime edit from a second device → chat.
- Verify no breaking API mismatches by comparing mobile `api.ts` calls against `backend/src/**/*.controller.ts` route paths + DTO shapes.
- Add a lightweight test: at minimum, a single unit test for `applyBoardChange` (`src/lib/board-types.spec.ts`) since `jest`/`ts-jest` is configured for backend; configure `jest-expo` for mobile optionally (deferred — not a hard gate).
- Lint must pass with no new warnings.

---

## 9. Risks & Mitigations

| Risk | Mitigation |
|---|---|
| `react-native-draggable-flatlist` nested scroll inside `ScrollView` can be janky | Use a nested `FlatList` per section instead of `ScrollView` for items; keep sections in a vertical `FlatList`. |
| New native deps (`@react-native-community/datetimepicker`) require native build | Add via `npx expo install` (compat plugin included); if `expo-modules` not installed, use a pure-TS date picker fallback for web. |
| Google OAuth requires a backend token-exchange endpoint not yet built | Mark backend task explicitly; fallback: web-redirect `AuthSession` flow if no backend change allowed. |
| `expo-router/ui` import in `app-tabs.web.tsx` may not be installed | Verify `expo-router/ui` exists; if not, convert `app-tabs.web.tsx` to use the same `NativeTabs`-free `Tabs` API or delete stale web tabs. |
| Realtime chat currently broken due to event name drift | Fix is isolated to `socket.ts` + `chat/[id].tsx`; backend needs no change. |
| Saved boards endpoint missing | Add backend `GET /boards/saved`. |
| `createItem` sectionId mismatch | Fix client payload; no backend change. |

---

## 10. Open Questions (decisions to confirm before implementation)

1. **Google OAuth flow:** Should the backend add `POST /auth/google/mobile` (token exchange), or should mobile use a web-redirect `AuthSession` against the existing `/auth/google` flow? (Recommendation: token-exchange endpoint — cleaner native UX.)
2. **Saved boards:** Is a dedicated `/boards/saved` route acceptable, or should saved boards be served under `/users/me/saved`? (Recommendation: `/boards/saved`, consistent with `/boards/mine`.)
3. **Scope for this pass:** Confirm "Should"-level items (map view, comments, saved tab) are included; "Could/Won't" (AI, ads, push, offline-first) remain deferred.

---

## 11. High-Level Task Order

1. Foundation: auth store, route guard, toast, API client fixes, socket event fix.
2. Auth: logout, Google OAuth (+ backend token-exchange).
3. Boards editor: create/edit, cover upload, dates, section CRUD + reorder, item types/places/images/dates + edit + reorder.
4. Discovery: explore search, following feed fix, saved boards (+ backend `/boards/saved`).
5. Comments UI.
6. Chat polish: unread, read-on-open, typing.
7. Map view (optional).
8. Lint + typecheck + smoke on device.



---

# Implementation Plan — Production polish (added 2026-09-17)

## Goal
Production readiness across all three apps: every client-side API call goes through React Query (web + mobile), web adopts Next 16 Cache Components, middleware-level route guards in all three layers, zero `any`/`unknown` leaks, production-grade caching/perf, root `pnpm dev` to start all 3 projects at once, and all preexisting errors fixed.

## Phase 1 — Root tooling + hygiene ✅
- [x] Root `package.json` (private) with `concurrently` and `pnpm dev` → all three projects at once (backend `start:dev`, web `dev`, mobile `expo start`) with color-banded prefix output
- [x] `dev:b` / `dev:w` / `dev:m` / `dev` (skip mobile) / `build` / `test` scripts
- [x] Delete ~12 stale root `*.txt` logs (`backend-build.txt`, `backend-gates*.txt`, `mobile-*.txt`, `web-*.txt`, etc.)

## Phase 2 — React Query on mobile (parity pass) ✅
- [x] `src/lib/query-keys.ts` — centralized `queryKeys` factory (`me`, `settings`, `board(id)`, `boards(scope)`, `profile(id)`, `conversations`, `comments(boardId)`…) so invalidation is consistent
- [x] Configure global `staleTime`/`gcTime`/`retry` on the existing QueryClient in `_layout.tsx` (with `persistQueryClient`)
- [x] Audit every screen/component that fetches; convert remaining `useEffect`+`fetch`/`useState` fetch flows to `useQuery`/`useMutation` (settings save, profile refresh, any socket-adjacent REST reads)
- [x] Verify the settings form populates when `user` loads async (the `sync-in-effect` fix may need a `key={user?.id}` remount)

## Phase 3 — React Query on web ✅
- [x] Add `@tanstack/react-query` to `web/` + `app/providers.tsx` (`"use client"` QueryClientProvider: `staleTime: 30s`, `retry: 1`, `refetchOnWindowFocus: false`) mounted in `app/layout.tsx
- [x] Migrate all client fetching to hooks (calls still flow through `authFetch`/`lib/api.ts` for the centralized token refresh):
  - `app/boards/page.tsx`, `components/board-detail.tsx` (+ like/save/comment mutations with optimistic updates + invalidation), `components/following-feed.tsx`, `components/user-profile.tsx`, `app/settings/page.tsx` (profile + settings mutations), `components/search-results.tsx (debounced)`, `components/explore-feed.tsx`, `components/board-members.tsx`, `components/board-chat.tsx` (initial history through the query cache; socket events unchanged)
- [x] `lib/api.ts` unchanged as the single transport layer; hooks live in `web/lib/queries.ts`

## Phase 4 — Middleware / route guards in all three layers ✅
- [x] **Web** `web/proxy.ts` (Next 16 middleware replacement): guard `/boards/**`, `/settings`, `/onboarding`, `/chat/**`, `/following` by checking `tb_refresh_token` cookie presence → redirect `/login?next=…`; public routes untouched
- [x] proxy.ts runs on Node runtime and can read cookies; response via `NextResponse.redirect()`
- [x] `next.config.ts` `headers()` — security headers (HSTS, nosniff, Referrer-Policy, frame-ancestors CSP) since helmet CSP is disabled at the API layer
- [x] **Mobile** `useAuthGuard` hook (mounted in the root layout) — redirect to sign-in/onboarding when unauthenticated (Zustand `useAuth` status + router)
- [x] (token-refresh interceptor in `api.ts` already acts as the client "middleware")
- [x] **Backend** tighter `@Throttle()` on auth/places routes (AGENTS §6), verify 401/429 behavior

## Phase 5 — Production-grade caching & perf ✅
- [x] Web: enable `cacheComponents: true` in `next.config.ts`
- [x] Web: adopt `"use cache"` + `cacheLife`/`cacheTag` on public server surfaces (home/explore shell, public board metadata) with `<Suspense>` around dynamic API reads (`cookies()`); if fallout exceeds public paths, scope to route-level config and document
  - `web/lib/cached.ts` holds the cached scopes: the public explore feed (`cacheLife({ stale: 30, revalidate: 60, expire: 300 })`, tag `explore-feed`) and the public board *metadata* only (`stale: 300, revalidate: 3600, expire: 86400`, tags `board:{id}` + `public-boards`)
  - the board payload itself stays a request-time read — it carries the viewer's role (AGENTS §4)
- [x] Web: `next/image` sizes/priority on LCP covers; Link prefetch audit
- [x] LCP covers: add `priority` to the first card cover; `sizes` on all covers
- [x] Mobile: FlashList on all long lists; `expo-image` everywhere; React Query `staleTime` tuning
- [x] Backend: verify every Redis write has TTL + Postgres fallback (AGENTS §6); feed version-bump invalidation intact
  - audit result + fixes: like/save membership sets now carry a 7d TTL with a freshness stamp
    (`counters:stamp:*`) and self-heal from Postgres when the stamp is gone; `trending:boards`
    (24h) is rebuilt from Postgres by the cron and falls back to a Postgres count on read;
    `counters:dirty` (24h) is consumed every 5 min; the cache-manager store applies a 24h
    default TTL; the explore feed counts fall back to Postgres when Redis is down
  - intentional exception: `v:feed:explore` keeps **no** TTL — it is a monotonic invalidation
    counter, and an expiry would let an old cache key be served again (architecture.md §5.4)

## Phase 6 — Type safety enforcement ✅
- [x] Add `@typescript-eslint/no-explicit-any` + related no-unsafe rules to web/mobile/backend eslint configs
- [x] Fix every reported case (initial scan found none beyond false positives)

## Phase 7 — Cleanup pass (2026-11-26) ✅
- [x] **Web is read-only for boards** (product decision): the itinerary/canvas editor and its
  write-endpoint client were removed — `web/components/board-editor.tsx` and `web/lib/board-edit.ts`
  deleted, `web/lib/boards.ts` keeps board-level CRUD only (list/create/update cover), and
  `react-draggable` dropped from `web/package.json`
  - the web still *shows* everything the mobile editor creates: typed blocks (booking / expense /
    checklist), per-stop date + time, and the read-only canvas viewer
  - board members on the web see "Editing this board happens in the mobile app."
- [x] **OAuth redirect no longer leaks the access token** — `GET /auth/google/callback` sets the
  httpOnly cookies and redirects to `/auth/callback` with an empty query string; the web callback
  page exchanges the refresh cookie for an access token (`refreshAccessToken()`), keeps it in memory
  and redirects into the app (`backend/src/auth/auth.controller.ts`, `web/app/auth/callback/page.tsx`)
- [x] **Cache TTL race closed** — `UpstashKeyvStore.setMany` now writes every key with
  `SET … EX` in a single pipeline instead of `mset` + a second `expire` pipeline
- [x] **HTTP-level (e2e) API tests** — `backend/test/auth.e2e-spec.ts` and
  `backend/test/boards.e2e-spec.ts` boot a real Nest app (global JWT guard, global validation
  pipe, cookie parser) with a fake JWT strategy and faked services: 15 tests covering the auth
  cookie contract, the token-free OAuth redirect, 401s on protected routes and DTO validation.
  `pnpm test` now runs the unit suite **and** the e2e suite
- [x] Docs synced (`features.md`, `plan.md`, `architecture.md`, `EDITOR_V2_PLAN.md`, `issues.md`,
  `testing.md`, the three READMEs)

## Verification ✅
- [x] Backend: `pnpm lint && pnpm build && pnpm test` (66 unit + 15 HTTP e2e = 81 tests)
- [x] Web: `pnpm exec tsc --noEmit` + `pnpm build`
- [x] Mobile: `pnpm exec tsc --noEmit` + `pnpm exec eslint .`
- [x] Apply migrations 0003–0009 to dev DB; smoke-test `GET/PATCH /users/me/settings`
  - the dev DB already carries all 10 migrations (`pnpm db:check` → `migrations_applied=10`)
  - smoke-tested against the running API with the QA account: `GET /users/me/settings` returns the
    row, `PATCH` applies `currency` / `emailUpdates` and the values were restored afterwards
  - smoke-tested `POST /boards/:id/sections/:sectionId/copy-to-board` (day + 2 stops copied into
    another board, then the copy was deleted again)
- [x] Update `plan.md`/`architecture.md` where decisions changed (shared package, proxy.ts, React Query adoption)
- [x] Commit in logical chunks (no AI footers per AGENTS §9)

