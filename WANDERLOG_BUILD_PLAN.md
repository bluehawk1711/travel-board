# Wanderlog-Informed Build Plan — travel-board

**Source:** feature inventory reverse-engineered from `Wanderlog.apk` (see `tmp-rea-clone/REA_FINDINGS.md`;
raw material in `tmp-rea-clone/extracted/`: `analytics_events.txt` (985 UX events), `api_endpoints.txt`
(186 endpoints), `screen_image_names.txt` (114 flows), `hbc_strings*.txt` (UI copy),
`index.decompiled.js` (135 MB, full shipped app logic)).
**Grounded against:** `features.md` (MoSCoW), `plan.md` (mobile completion plan), current backend
(`backend/src/*`: auth, boards, chat, comments, counters, discovery, follows, notifications, places, push, uploads, users).

**Method:** Wanderlog's inventory is used as *evidence of what a travel app actually needs*, not as a
backlog. Anything already Must/Should in `features.md` keeps its priority; Wanderlog only (a) proves
orderings, (b) surfaces missing UX patterns, (c) adds a few post-MVP candidates. Nothing here silently
changes `features.md` — promotions are proposed explicitly in §9.

**Framework reference:** Wanderlog = React Native (Hermes) + Expo + embedded React web bundle. Our stack
(NestJS + Drizzle/Postgres + Upstash, Next.js 16 web, Expo mobile) matches the architecture, so every
item below lands in code we already own.

---

## Priority summary

| Phase | Name | Why now | Size |
|---|---|---|---|
| **P0** | Correctness & gap audit | 6 known mobile bugs make current features look broken | S |
| **P1** | Board editor completeness | Core loop (create → plan → share); Wanderlog's whole product is one document with typed blocks | M |
| **P2** | Places, place card & map | Second-most-valuable loop; Wanderlog aggregates details into one card call | M |
| **P3** | Discovery, share & comments parity | Pinterest half of the product; only works if P1 boards are complete | M |
| **P4** | Realtime & collaboration polish | Already Must in `features.md`; Socket.IO exists but has event mismatches | S–M |
| **P5** | Growth & UX patterns | Wanderlog's differentiator is pattern density, not features: tours, empty states, instrumentation | M |
| **P6** | Post-MVP tier 1 (trip utilities) | Expenses, checklist, day autofill, link/photo import — Wanderlog treats these as core retention | L |
| **P7** | Post-MVP tier 2 (media, AI, money) | Journal/story, AI builder, push, offline, Pro tier | L+ |
| **Won't** | Out of scope | See §10 | — |

Ordering rule: **one phase ships (lint + build + tests + a manual walkthrough) before the next starts.**

---

## P0 — Correctness & gap audit (S, ~1–2 days)

Nothing new. Make what exists truthful.

1. Fix the six verified bugs from `plan.md §0`:
   - `mobile/src/lib/socket.ts` → emit `conversation:join`, listen `message:new` (backend `chat.gateway.ts:92,110,127`).
   - `api.createItem` must send `{ type, sectionId, … }` (backend `CreateItemDto` requires `sectionId`).
   - `following.tsx` → `GET /explore/following`, not `?sort=newest`.
   - Home screen needs a "create board" entry point.
   - Settings sign-out → `POST /auth/logout` (endpoint already exists).
   - Type `unreadCount` on `ConversationSummary`.
2. Gap audit checklist (tick against `features.md` **Must** column, web + mobile each):
   board create/edit/delete, cover upload, visibility, sections CRUD + reorder, items CRUD + reorder,
   save/like, share link, invite + roles, explore feed, places search, map view, realtime edits, chat.
   Record results as a short table in `issues.md`.
3. Quality gates green: `backend/ pnpm lint && pnpm build && pnpm test`; `web` and `mobile` typecheck.

**Exit:** every Must either ✅ or filed in `issues.md` with a phase; no known broken flows.

---

## P1 — Board editor completeness (M)

Wanderlog's core is a single trip document built from **typed blocks in ordered sections** — ours is
boards/sections/items, same shape. Their block verbs (44× `onAddBlock`, reorder, collapse, per-item
timing) map 1:1 onto our endpoints, which mostly already exist (`PATCH /boards/:id/items/reorder`,
`PATCH /boards/:id/sections/reorder`, `POST /boards/:id/copy`, section/item CRUD).

**Backend (small):**
- Confirm `boardItemTypeEnum` (`PLACE, IMAGE, NOTE, LINK, RESTAURANT, HOTEL, ACTIVITY`) flows through
  DTO validation on create/update — mobile currently doesn't send `type`.
- Add `startsAt`/`endsAt` (per-item date-time) + optional `position` semantics check; migration via
  `drizzle-kit generate` (§ AGENTS §4).
- Add `GET /boards/:id/export?format=json` stub only if PDF export is scheduled later — otherwise skip.

**Mobile (`plan.md §4` is the spec):** board edit screen, cover upload, dates + `boardType`,
section rename/delete/reorder, item type picker, item edit/delete modals, drag reorder
(`react-native-draggable-flatlist` already installed), item date/time picker, add `sections:reordered`
case to `applyBoardChange`.

**Web:** parity pass for the same editor affordances (React Query phases in `IMPLEMENTATION_PLAN.md`
first if not done — editor mutations should go through it).

**Exit:** a user can build a complete itinerary board on phone and desktop without hitting a missing
control. Verified by a scripted walkthrough (create → 3 sections → add each item type → reorder →
share → second account edits live).

---

## P2 — Places, place card & map (M)

Wanderlog collapses search/details/photos/reviews into **one aggregated call** (`/api/placesAPI/
getPlaceDetailsAndCardData`) and always attaches a `placeId` to the item. We have `GET /places/search`
and `GET /places/photo` but no details card.

**Backend:**
- New `GET /places/details?placeId=` aggregating Google Place Details (details + photos + top review
  snippets) behind the existing 24 h cache-aside layer (AGENTS §6: billed call ⇒ cached, key only
  server-side). Reuse `UpstashKeyvStore`; add `places:details:{placeId}` with TTL and a version key if
  the shape changes.
- Keep photo proxy as-is (`GET /places/photo`).

**Mobile:** place-search sheet (`mobile/src/components/place-search.tsx`) wired into add-item; selecting
a place fills `placeId`, title, category (RESTAURANT/HOTEL/ACTIVITY auto-set from the place type);
place detail bottom sheet (photo carousel, rating, price level, address, "add to board").

**Map view:** `react-native-maps` (installed) read-only map of a board's place items → then marker
clustering only if boards exceed ~30 pins. Web: same data via a simple grid/pin map component.

**Exit:** search → place card → typed item → visible on the board map, all within one session; verify
the cache actually absorbs a repeated details request (Redis hit, no second Google call).

---

## P3 — Discovery, share & comments parity (M)

Pinterest half: Wanderlog grows through share links, journals and "save to trip" pickers.

- **Feed fixes:** following feed bug (P0) + board search by destination/title; keep version-key feed
  cache and bump `v:feed:explore` on board create/delete/visibility (already the pattern).
- **Share:** public link (`/b/{slug}` or existing visibility flow) + native share sheet
  (`expo-sharing`/`Share.share`) — Wanderlog's share-encouragement modal shows *after* a first share,
  not before.
- **Save-to picker:** "Save to…" bottom sheet with inline create-new-board (features.md Must; backend
  `POST /boards/:id/save` + `GET /boards/saved` already exist).
- **Comments:** backend `comments/` module exists — wire UI on board detail (web + mobile), with
  optimistic insert and `board:updated`-style socket event if not present.
- **Follows:** `follows/` exists; ensure following-a-user from profile surfaces their public boards in
  the following feed.

**Exit:** two accounts can discover → save → comment → share a board end-to-end on both clients.

---

## P4 — Realtime & collaboration polish (S–M)

Already Must; do it after the editor is stable so events have something to carry.

- Socket contract: single shared client, `board:join/leave`, `board:updated`, `section:reordered`,
  `item:reordered`, presence heartbeat (30 s), exponential reconnect (AGENTS: Redis-backed presence
  keys with a Postgres fallback for member lists).
- Invite flow: email/user autocomplete (we have `users/` + `chat/`), roles Owner/Editor/Viewer
  enforced in the **service layer** (AGENTS §2.4), view-only render path on both clients.
- Chat polish: unread badges, typing indicators, read-on-open (all Should in `features.md`).
- Conflict policy stays last-write-wins (per `features.md`); CRDT stays Won't-for-v1.

**Exit:** two devices editing the same board see each other's adds/reorders within ~1 s; a Viewer
cannot mutate (asserted by a service-level test, not UI).

---

## P5 — Growth & UX patterns (M) — the highest-leverage Wanderlog borrowings

These are pattern-level, cheap, and apply to everything built above. Evidence: 985 analytics events,
114 promo/modal images, 17 onboarding demo videos, empty-state copy in `hbc_strings*.txt`.

1. **Feature tour:** one-time onboarding that demos *our* features with short MP4/Lottie steps
   (Wanderlog ships `assets_videos_longonboardingsurvey__*.mp4`: explore, itinerary, checklist,
   directions, reservations, split expenses, offline…). Ship 4–6 steps max.
2. **Empty-state promo cards:** every empty screen (no boards, no places, no comments) gets a
   one-line benefit + CTA instead of blank space; reuse `web/components/ui` + shadcn blocks (AGENTS §4 ★).
3. **Tooltips/badges for new features** + "first time" flags (server-driven via `/config/globalConfig`
  -style endpoint or local storage — prefer local).
4. **Analytics taxonomy:** adopt Wanderlog's naming shape (`click{Verb}{Noun}{Context}`,
   e.g. `clickOptimizeRouteButtonOnMap`) as our event naming convention; write the initial ~30-event
   list into `features.md` or a new `analytics.md` and instrument web + mobile with the project's
   analytics provider of choice (gravity_index search before adding a vendor).
5. **Toast/error surface:** no silent catches (mobile plan already adds `use-toast`).

**Exit:** first-run walkthrough shows the tour once; 30 events fire in dev builds with expected names.

---

## P6 — Post-MVP tier 1: trip utilities (L, ordered by Wanderlog evidence)

| # | Feature | Wanderlog evidence | Notes |
|---|---|---|---|
| 1 | **Budget / split expenses** | `budgetTab`, `splitexpenses` tour video, `ExpenseBlock` | items of type `EXPENSE` (new enum value) + `counters`-style Redis sums with Postgres fallback (AGENTS §6.2). Currently Could in `features.md` → propose **Should**. |
| 2 | **Checklist** | `checklistSections`, `checklist` tour video | Sections of type CHECKLIST or items with `checked` flag; trivial schema add. |
| 3 | **Day autofill / route optimize** | `/api/tripPlans/autofillDay`, `/api/directions/optimizeRoute` | Distance matrix via our Places/directions proxy, cached hard. |
| 4 | **Import pipelines** | import from link, pasted text, photo gallery, Gmail, share sheet | Start with **share-sheet → board** (we already have `uploads/` + Android share intent pattern from Wanderlog's `ShareExtensionModule`) and **paste link → place extraction**. Photo→place and email import later. |
| 5 | **PDF export** | `DownloadTripPlans` | Defer until 1–3 are done; web-first (print CSS or a lib). |

**Exit per item:** schema migration + service tests + one client surface + lint/build/test green.

---

## P7 — Post-MVP tier 2: media, AI, money (L+)

- **Journal / trip story** (photo → geotagged stops → publishable story) — Wanderlog's biggest
  engagement surface; needs media storage + location permissions first.
- **AI trip builder** (already Should in `features.md`): destination + days + style → draft board that
  edits like any board. Billed ⇒ cache aggressively, throttle (`@Throttle` on the AI route), keys
  server-side only. gravity_index search for the model provider when we start.
- **Push notifications** (`push/` + `notifications/` already exist): invites, comments, trip-date
  reminders. Wanderlog adds flight status — we skip.
- **Offline access**, **Pro/Stripe tier**, **gamification (visited places/levels)** — all deferred;
  monetization via gravity_index when scheduled.

---

## Execution order (single sequence)

```
P0 correctness → P1 editor → P2 places+map → P3 discovery/share/comments
    → P4 realtime → P5 UX patterns → (ship MVP per features.md cut line)
    → P6.1 expenses → P6.2 checklist → P6.3 autofill/optimize → P6.4 imports → P6.5 PDF
    → P7 journal → P7 AI → P7 push → P7 offline/Pro
```

P1–P4 = the MVP cut line in `features.md`. P5 runs *alongside* P1–P4 (patterns are added as each
surface is built, not bolted on after).

---

## 9. Proposed `features.md` adjustments (for your confirmation, not yet applied)

| Feature | features.md now | Proposed | Why (Wanderlog evidence) |
|---|---|---|---|
| Budget / split expenses | Could | **Should** | First-class tab + dedicated tour video; cheap with our schema |
| Checklist | not listed | **Should** (add) | Tour video + section type; near-zero backend cost |
| Import from share sheet / link | not listed | **Should** (add) | Their entire top-of-funnel |
| Feature tour + empty-state promos | not listed | **Should** (add) | Proven retention pattern; client-only |
| Analytics event taxonomy | not listed | **Should** (add) | 985-event map exists as a template |
| Board templates | Could | keep Could | Their "create example trip" exists but is not core for us |
| Move item between sections | Could | keep Could | Rare vs. cost |
| Journal / trip story, offline, gamification | Won't/Could | keep | Tier 2 (P7) |

---

## 10. Won't build (explicitly out of scope)

- SEO geo/itinerary landing pages + editorial guides content machine (their acquisition engine, not ours).
- Affiliate deals (Kayak/Booking/Expedia/GetYourGuide), flight deals, hotel price-drop tracking.
- Ads landing pages / ad survey flows; browser extension; loyalty/points prompts.
- 30-locale i18n at Wanderlog scale (keep i18n infrastructure, ship EN + 1–2 locales).
- Real-time cursors/CRDT (last-write-wins stands), flight status, background GPS trip tracking v1.

---

## Verification discipline (every phase)

- `backend/`: `pnpm lint && pnpm build && pnpm test` (AGENTS §8), then boot-smoke changed routes.
- `web/`, `mobile/`: typecheck + a manual walkthrough of the changed flow (tests where the repo already
  has them — don't add a framework for one assertion).
- Migrations: `pnpm drizzle-kit generate --config=./src/db/drizzle.config.ts` only for real schema changes.
- New user-facing strings go into `backend/src/common/messages.ts` (AGENTS §5) — never inline.
- No push/deploys without an explicit ask (AGENTS §9.3).

**Reference artifacts:** `tmp-rea-clone/REA_FINDINGS.md`, `tmp-rea-clone/extracted/*`, `features.md`,
`plan.md`, `IMPLEMENTATION_PLAN.md`.
