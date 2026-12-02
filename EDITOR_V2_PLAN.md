# Editor v2 Plan — Two-Mode Board Editing, Trip Chat/Reactions, Wanderlog Feature Integration

**Status:** Proposed · **Scope:** `mobile/` first, `backend/` where noted, `web/` parity later.
**Inputs:** `tmp-rea-clone/REA_FINDINGS.md` + `tmp-rea-clone/extracted/` (Wanderlog APK 2.226),
current `mobile/src/app/board/[id].tsx` (1,620 lines), `backend/src/boards|chat|comments`,
`features.md`, `plan.md`, `WANDERLOG_BUILD_PLAN.md`.

**One-line thesis:** the board editor is currently one long scroll of nested draggable lists wrapped in
entrance animations and a live Skia shader, with a server refetch after every edit — that is why editing
feels broken and laggy. Fix that first, split the document into **two real editors** (Itinerary cards and
a freeform Canvas), then layer trip-room chat, reactions and typed blocks on top.

---

## 0. Decisions taken in this plan (and why)

| # | Decision | Rationale |
|---|---|---|
| D1 | Keep **one** data model (`boards` → `sections` → `items`) and add optional canvas geometry — do **not** build a parallel `canvas_nodes` table | Place/note/image items must be the same rows in both editors; a second table would duplicate places and break search, map and counters (`AGENTS.md §2.2` Postgres is the single source of truth). |
| D2 | `board.boardType` selects the editor: `ITINERARY` → Cards editor, `FREEFORM` → Canvas editor. A board can be **switched**, geometry is preserved | The enum and UI picker already exist (`backend/src/db/schema.ts:34`, `mobile/src/components/board-form.tsx:284`), so this ships without a new concept. |
| D3 | Itinerary editor = **one virtualized draggable list** (day headers interleaved with stop rows), Canvas = **one transformed viewport** | Removes the nested `NestableDraggableFlatList` inside `NestableScrollContainer` stack that exists today (`[id].tsx:1105,1191`) — the main structural source of jank. |
| D4 | Edits are **optimistic** (React Query `setQueryData`) and reconciled by socket events; **no `query.refetch()` after a mutation** | Today every add/rename/delete/reorder refetches the whole board and replays entrance animations. |
| D5 | Reactions are a **generic `reactions` table** (`targetType, targetId, emoji`) with Redis counters + Postgres fallback | One mechanism serves board items, comments and chat messages — matches Wanderlog's single `ReactionSelector`/`ReactionsBottomSheet` vocabulary while following `AGENTS.md §6`. |
| D6 | Canvas geometry writes are **batched** (`PATCH …/canvas/nodes`, one commit per gesture end + ≤10 Hz mid-drag) | A drag emits hundreds of frames; per-frame HTTP writes would hammer Postgres and the socket room. |
| D7 | Undo/redo for the canvas is **client-side command history** in v1 (no server versioning) | `features.md` keeps "version history" as Won't-for-v1; local undo is table stakes for a canvas but needs no schema. |
| D8 | Wanderlog's canvas-like surface does **not** exist in the APK — the Canvas is our differentiator, not a clone | Evidence: no whiteboard/canvas/sketch functions in `extracted/function_names.txt` (only Skia draw internals); the collaborative primitives present are `EditorCursor` (rich-text) and gesture-handler's `PanGesture`/`PinchGesture`/`RotationGesture`. |

---

## 1. What the evidence actually says

### 1.1 Wanderlog (from `tmp-rea-clone/extracted/`)

| Area | Evidence | Takeaway for us |
|---|---|---|
| Block-based trip document | `clickAddBlockButton`, `clickSectionEndAddBlockButton`, `clickEditBlock`, `clickMenuMoveBlock`, `clickRearrangeSections`, `openSectionSelectionModal` (`analytics_events.txt`); `TripPlanBasePlaceBlock`, `TripPlanCardActions`, `TripPlanTimeBadge`, `TripPlanSectionsActionList` (`function_names.txt`) | Cards per stop with an action sheet is the core interaction — not inline toolbars on every card like we have now. |
| Move/copy between days | UI strings `Moved {{count}} place to {{sectionName}}`, `Copied {{count}} item to a new section`, `Moving {{count}} item failed`; `TripPlanAndSectionSelectBottomSheet` | Cross-day movement is a **first-class** verb. We have no endpoint for it today. |
| Typed blocks | `TripPlanChecklistBlockView`, `BlockExpenseItem`, reservation/flight/hotel block edits in strings (`…ReservationBlockEdited`, `FlightBlockEdited`, `HotelBlockEdited`) | Extend `board_item_type` beyond place/note/link (Phase 4). |
| Reactions | `Reaction`, `ReactionBaseButton`, `ReactionButton`, `ReactionSelectButton`, `ReactionSelector`, `ReactionsBottomSheet`; analytics `clickReactionButton`, `clickReactionCount`, `clickSelectableEmojiChip` | Reactions are a selector + count chip pattern. Build exactly that. |
| Chat | `clickChatMessage`, `clickChatSuggestion`, `openTripPlanAssistantChatActions`; board conversation exists in our API already (`GET /chat/boards/:boardId`) | The trip room can reuse our `conversations(type=BOARD)` + ChatGateway. |
| Presence / collab | `board:presence` equivalent exists in our `BoardsGateway`; `EditorCursor` only for rich text | Presence avatars + cursors make the canvas feel multi-user; cursors are ephemeral. |
| Drag affordance | String `Drag this down to make the map full screen`; `activateAfterLongPress` in bundle | Long-press drag is expected, but our hit target is a 14 px icon (`[id].tsx:300`) — too small. |

### 1.2 Our code — confirmed defects (not speculation)

| # | Where | Defect |
|---|---|---|
| B1 | `backend/src/boards/boards.controller.ts` (route list) | **No move endpoint.** An item can only be reordered *inside* its section (`PATCH /boards/:id/items/reorder`). "Add a place to any day" and "drag a stop to another day" are impossible by design. |
| B2 | `mobile/src/app/board/[id].tsx:1013` (`handleQuickAddItem`) | Quick-add always opens the **first** day; the item form has no day picker (`item-form-modal.tsx` props: `boardId`, `sectionId` fixed). |
| B3 | `[id].tsx:1105,1191` | `NestableDraggableFlatList` nested inside `NestableScrollContainer`, both with `disableVirtualization` — every row/dot/line mounted, nested measure passes on every frame, and the inner list steals pan gestures. |
| B4 | `[id].tsx:205,1125,1250` | `Reveal` (`FadeInDown … springify()`, `premium/motion.tsx:20`) wraps every list row and day block, with `delay={sIndex*60}` / `i*40`; lists re-mount on each `query.refetch()`, replaying spring animations during/after edits. |
| B5 | `[id].tsx:963,1285` | `Dissolve` renders a 3-layer Skia `Aurora` shader (`react-native-effects`) behind the hero and map panel and animates continuously — GPU work while you scroll the list. |
| B6 | `[id].tsx:684,706,735,748,770,792,815` etc. | Every mutation calls `query.refetch()`; combined with `live ?? query.data` and `setLive` only from sockets, one missed socket event leaves the board **permanently stale**, and every refetch rebuilds the whole tree. |
| B7 | `mobile/src/lib/board-types.ts:100` | `applyBoardChange` appends `item:created` at the end of the section and never sorts by `position`; `item:updated` cannot reorder. Collaboration therefore drifts out of order. |
| B8 | `[id].tsx:300` | Drag starts from a 24×14 px `reorder-two-outline` icon with `delayLongPress={120}` inside a scroll container — on Android the scroll gesture usually wins. |

**Perf suspects ranked (measure, don't assume):** B3 nested lists → B5 shader → B4 entrance animations → B6 refetches → B7 ordering churn. Phase 1 removes all five; the Phase 1 exit gate is a measured frame budget, not "feels better".

---

## 2. Target experience

### 2.1 Mode A — Itinerary (Cards)

```
┌ Board header (title, dates, presence stack, chat pill) ┐
│ Day 1  Fri, Oct 30                 ⋯ (rename/move/… )  │  ← sticky day header
│   ┌ 08:30  [Dining]  Ichiran Ramen        photos  ⋯ ┐  │  ← card, long-press anywhere to drag
│   ┌ 10:00  [Place]   Senso-ji             map     ⋯ ┐  │
│   + Add stop                                            │
│ Day 2  Sat, Oct 31                                     │
│   …                                                     │
└ [ + Stop ]  [ + Day ]  [ Chat ]            (FAB dock)   ┘
```

- **Drag:** long-press anywhere on a card (250 ms) → card lifts; drop inside the day reorders, drop over another day's header/body moves it there. Haptic on lift and drop.
- **Add to any day:** the item sheet has a day selector (default: the day you tapped from, or Day 1); "Add another" keeps the sheet open for rapid entry (Wanderlog's `addPlaceBottomSheetSectionsOptions` pattern).
- **Card actions:** `⋯` opens a bottom sheet — Edit, Add to day…, Copy to day…, Open in Maps, Share, Delete. Replaces the five inline 24 px buttons.
- **Multi-select (Phase 4):** long-press → "Select" mode; move/copy/delete N stops (matches `Moving {{count}} item` strings).

### 2.2 Mode B — Canvas (Figma-like)

- Infinite pannable/zoomable surface (0.25×–2.5×), pinch + two-finger pan, snap to grid (8 pt) and to other node edges.
- Node types: **place card** (photo, title, rating), **image** (crop/rotate/round corners via `expo-image-manipulator`), **text/note**, **day frame** (a `section` rendered as a titled frame that can contain items), **sticker/emoji**, **member avatar**.
- Selection → bounding box with corner handles (resize), rotate handle, z-order controls, duplicate, delete; toolbar: Select, Hand, Text, Image, Place, Day, Sticker.
- Frames = days: dropping a place inside a day frame sets its `sectionId`, so the same item appears in the Itinerary editor. That is the bridge between both modes and the reason for D1.
- Bottom dock: undo/redo (local), layers, chat pill with unread count, presence avatars, zoom-to-fit.
- Live cursors for collaborators (color per user), faint, ephemeral.

### 2.3 Trip room (both modes)

Persistent chat pill in the header (avatars + unread badge). Opens a sheet, not a route, so you never lose the board:
message list → reactions (long-press a message, or the reaction count chip) → composer with typing indicator.
Board items and comments get the same reaction chip row. Presence: "3 planning now" from `board:presence`.

---

## 3. Data model & API

### 3.1 Schema changes (one migration, `0006_editor_v2`)

`backend/src/db/schema.ts`:

```ts
// board_items — canvas geometry (null = itinerary-only item)
canvasX: doublePrecision('canvas_x'),
canvasY: doublePrecision('canvas_y'),
canvasW: doublePrecision('canvas_w'),
canvasH: doublePrecision('canvas_h'),
rotation: doublePrecision('rotation').notNull().default(0),
zIndex: integer('z_index').notNull().default(0),
/** per-type extras: checklists, reservations, expenses, text styling */
metadata: jsonb('metadata').$type<Record<string, unknown>>().default({}),
/** nullable for FREEFORM canvas items that live outside any day frame */
sectionId: uuid('section_id').references(() => boardSections.id, { onDelete: 'cascade' }),

// board_sections — day frames on the canvas
canvasX / canvasY / canvasW / canvasH: doublePrecision(...),
color: text('color'),

// bars
export const reactionTargetEnum = pgEnum('reaction_target', ['BOARD', 'ITEM', 'COMMENT', 'MESSAGE']);
export const reactions = pgTable('reactions', { … }, // unique (targetType, targetId, userId, emoji), index by target
```

Migration notes: `sectionId` becomes nullable → existing rows unaffected; add a partial index
`board_items_board_section_position_idx` stays; regenerate with
`pnpm drizzle-kit generate --config=./src/db/drizzle.config.ts` (`AGENTS.md §4`).
`MESSAGES.BOARDS.*` gains the new error strings; nothing inline (`AGENTS.md §5`).

### 3.2 New/changed endpoints

| Method | Path | Body | Notes |
|---|---|---|---|
| `PATCH` | `/boards/:id/items/:itemId/move` | `{ sectionId, position }` | Validates target section belongs to board; renumbers both sections in one transaction; broadcasts `item:moved`. **Unblocks B1/B2.** |
| `PATCH` | `/boards/:id/items/batch` | `{ moves: [{ itemId, sectionId, position }] }` | Multi-select move/copy (Phase 4); per-item permission check. |
| `POST` | `/boards/:id/items` | existing + `sectionId?: string \| null`, `canvas?: {x,y,w,h,rotation,zIndex}` | `sectionId` required only for `ITINERARY`. |
| `PATCH` | `/boards/:id/canvas/nodes` | `{ nodes: [{ id, x, y, w?, h?, rotation?, zIndex? }] }` | Batch geometry; max 100 nodes/call; clamp to ±100 000 and min 40×40; broadcast one coalesced `canvas:nodes`. |
| `PATCH` | `/boards/:id/sections/:sectionId/frame` | `{ x, y, w?, h? }` | Day frame on canvas. |
| `GET` | `/boards/:id` | — | Adds geometry + `metadata` to items/sections (additive; mobile types extended). |
| `POST` | `/reactions` | `{ targetType, targetId, emoji }` | Idempotent toggle via unique constraint; returns `{ reacted, count }`. |
| `DELETE` | `/reactions` | same body | Toggle-off. |
| `GET` | `/reactions?targetType=&targetId=` | — | Batch read: `?targetType=ITEM&targetIds=…` for a board page. |
| `GET` | `/boards/:id/presence` | — | Fallback when socket is down (Redis `presence:board:{id}` with member-list fallback). |

Reaction counts: Postgres `reactions` is truth; Redis `reactions:{targetType}:{targetId}` SET per emoji
with `SCARD`/`SISMEMBER` reads and a rebuild path from Postgres, mirroring `counters/` (`AGENTS.md §6`).
Socket events (extend `BoardChangeEvent`): `item:moved`, `canvas:nodes`, `reaction:added`,
`reaction:removed`; chat events stay on `conversation:*` rooms (`chat.gateway.ts`).

### 3.3 Server broadcast shaping

- Geometry batches: the controller accumulates patches for ≤80 ms per board and emits one
  `canvas:nodes` event (`{ nodes: [...] }`) instead of one event per node.
- Chat/reaction events target the **board conversation room** as well as the board room, so a member
  in chat still receives them.
- Presence and cursors are Redis-only with TTL 30 s; losing Redis never loses data (`AGENTS.md §2.2`).

---

## 4. Mobile architecture

### 4.1 File layout (split the 1,620-line screen)

```
mobile/src/app/board/[id].tsx            → viewer shell (hero, stats, tabs, presence)
mobile/src/app/board/[id]/itinerary.tsx  → Cards editor (Mode A)
mobile/src/app/board/[id]/canvas.tsx     → Canvas editor (Mode B)
mobile/src/app/board/[id]/map.tsx        → exists
mobile/src/components/board/
  day-header.tsx          itinerary-section.tsx      stop-card.tsx
  stop-action-sheet.tsx   add-stop-sheet.tsx         day-picker.tsx
  canvas-viewport.tsx     canvas-node.tsx            canvas-toolbar.tsx
  canvas-selection.tsx    canvas-day-frame.tsx       canvas-cursor-layer.tsx
  trip-room-pill.tsx      trip-room-sheet.tsx        reaction-bar.tsx
mobile/src/lib/
  board-cache.ts          // optimistic patches + reducer (replaces applyBoardChange drift)
  canvas-geometry.ts      // snapping, clamping, z-order, fit-to-bounds
  canvas-history.ts       // local undo/redo stack
```

### 4.2 Itinerary list

- **One** `DraggableFlatList` whose `data` is a flattened `[DayHeader, Stop, Stop, …]` array
  (`getItemLayout` provided, `removeClippedSubviews` on Android).
- `onDragEnd`: if the drop index crosses a day-header boundary → `api.moveItem(...)`; otherwise
  `api.reorderItems(sectionIds…)`. Both are optimistic.
- `onDragBegin` → `scrollEnabled={false}` on the outer list; re-enable on end (gesture-handler's
  `activateAfterLongPress(220)` on the card, drag handle = whole card).
- No `Reveal`, no `Dissolve`, no nested list, no `disableVirtualization`.
- Sticky day headers via `stickyHeaderIndices` (or `SectionList`-style grouping inside the flat data).

### 4.3 Canvas rendering

- One `GestureDetector` (composed `Pan` + `Pinch` + `Tap`) on a full-screen container; the scene is a
  single `Animated.View` with `translateX/Y`, `scale` shared values. **RN views, not Skia**, so we keep
  reusing `ThemedText`, `Image`, `Chip` (`AGENTS.md §4`).
- Nodes: absolute-positioned `Animated.View`; only the **active** node runs a JS gesture; other nodes
  are static. During drag, geometry is written to a shared-value overlay and committed at gesture end
  (plus a 10 Hz throttle for collaborators).
- Node cap v1: 200; warn at 150. Images uploaded downscaled to ≤ 1600 px (`expo-image-manipulator`),
  server already caps at 5 MB (`uploads.controller.ts`).
- Text editing: in-place `TextInput` inside the node, commit on blur; no rich text in v1.
- Selection box + handles are drawn in the viewport layer (unscaled stroke width).

### 4.4 State & cache

- `mobile/src/lib/board-cache.ts`: pure reducer `applyChange(board, event)` that inserts/sorts by
  `position` and `zIndex` (fixes B7) and a `useBoardMutations()` hook doing `setQueryData` +
  rollback on error. `live` state is removed — the query cache becomes the single client copy.
- Socket reconnect → `invalidateQueries(['board', id])` once (this is the only refetch), so missed
  events heal.

### 4.5 Perf budget (the acceptance gate)

| Metric | Target | How measured |
|---|---|---|
| Drag frame time (10 days × 20 stops) | p95 < 16.7 ms, no frame > 50 ms | `adb shell dumpsys gfxinfo <pkg> framestats` + Perfetto trace |
| JS thread during drag | no long task > 40 ms | `react-native-performance` marks around `onDragEnd` |
| Screen open (cached) | < 800 ms to interactive | dev build + `performance.now()` marks |
| Canvas pan/zoom, 200 nodes | ≥ 55 fps sustained | Perfetto + `useFrameCallback` sample |
| Edit round-trip (optimistic) | UI updates < 50 ms, no refetch | network inspector shows one request, no `GET /boards/:id` |

No claim of improvement ships without these numbers recorded in the PR description
(`AGENTS.md §8` gates + measurement discipline).

---

## 5. Phased delivery

### Phase 1 — Stabilise the editor (est. 3–4 days) — *unblocks everything*

1. ✅ Extract `board-cache.ts` reducer + optimistic mutations; delete `live` state and all
   post-mutation `query.refetch()` calls (B6/B7).
2. ✅ Add `PATCH …/items/:itemId/move` + service transaction + `item:moved` broadcast + tests (B1).
3. ✅ Rebuild the Cards list as one `DraggableFlatList`; whole-card long-press drag; cross-day drop →
   move endpoint; remove `NestableScrollContainer` usage from the editor (B3/B8). Day headers drag
   too (order of headers reorders sections; stops follow their header) and stay in the same list.
4. ✅ Remove `Reveal` from rows and `Dissolve` from the hero/map panel (B4/B5).
5. ✅ Add-stop sheet: day picker ✅ / "Add another" ✅ ("Save & add another" keeps the sheet open with the type/day/date preserved).
6. ✅ Card `⋯` action sheet (edit / move / copy / maps / share / delete) — `stop-action-sheet.tsx`.

Not yet measured: the 8-day/40-stop drag p95 and two-device propagation checks below need a seeded
board on a device; everything else in the exit gate is green (see §8).
**Exit:** 8-day, 40-stop seeded board — drag reorder and cross-day move at p95 < 16.7 ms; two devices
see each other's changes in < 1 s; no `GET /boards/:id` after a mutation; `tsc`, `expo lint`,
`expo export --platform android`, backend `lint/build/test` green.

### Phase 2 — Canvas v1 (est. 7–9 days)

1. ✅ Migration `0009` (`canvas_w` / `canvas_h` / `rotation` / `z_index` on items, `canvas_x/y/w/h`
   on sections) + geometry fields on the item/section DTOs. ✅ `PATCH /boards/:id/canvas/nodes`
   (batch, one transaction, foreign ids rejected before any write, one `canvas:nodes` broadcast) and
   `PATCH /boards/:id/sections/:sectionId/frame`. Geometry is clamped by the DTO
   (`-50k…50k`, min 40 px) and by the client to the world bounds; VIEWER writes are rejected by the
   existing service guard. 6 new unit tests + 4 HTTP smoke checks.
2. ✅ `components/board/board-canvas.tsx`: viewport transform, single-finger pan, pinch zoom,
   zoom buttons, reset view and zoom-to-fit (bounds of nodes + frames); draggable node cards with
   image/icon; day frames rendered as titled, dashed containers with live stop counts.
3. ✅ Stops are added from the existing sheet (FAB / timeline) **and from the canvas** — a canvas add menu ("Add stop" / "Add day") sits top-left, mirrored from the itinerary editor.
4. ✅ Resize (corner handle), rotate (two-finger), z-order (front/back), duplicate, 8 px snapping,
   local undo/redo (nodes, z-order and frame moves) and drop-inside-a-frame → `moveItem`.
5. ✅ Image editing: uploads are downscaled to ≤1600 px before they leave the device (`lib/image-upload.ts`)
   and an **in-app crop/rotate step** runs before every upload (`components/image-edit-sheet.tsx`:
   rotate in 90° steps, crop presets Original / Square / 4:3 / 16:9 — `lib/image-edit.ts` holds the
   geometry). It replaces the system picker crop, which Android does not have.
6. ✅ Persist on gesture end: optimistic cache patch (`setItemGeometry` / `setSectionFrame`) then one
   batch `PATCH`; socket `canvas:nodes` / `item:updated` apply through `applyBoardChange`.
   Dragging a day header moves its stops with it in the same gesture (frame + node batch).
**Exit:** build a canvas board on phone: 3 day frames, 15 place cards, 5 images, 3 notes; pan at ≥ 55 fps
with 200 nodes; switch mode to Itinerary and see the same places under their days; reload keeps layout.

### Phase 3 — Trip room: chat, reactions, presence (est. 5–7 days)

1. ✅ `reactions` table (polymorphic BOARD/ITEM/COMMENT/MESSAGE, unique per user+emoji) +
   `GET /reactions` batch + `POST /reactions` toggle + `GET /reactions/reactors` (grouped by emoji,
   same `canView` / conversation-membership gate), 8 unit tests. `reaction:changed` is relayed to the
   board room or conversation room. No Redis counter mirror yet (Postgres `count(*)` is cheap at this
   size).
2. ✅ Board chat is reachable from the board FAB and `chat/[id].tsx` already has unread/typing/read.
   The conversation list now updates live from `message:new` (`useLiveConversations`) and the board
   FAB shows the trip-room unread badge; the trip room opens as a **modal presentation route**, so the
   board stays mounted underneath instead of being replaced by the chat route (deliberate choice — a
   sheet component would have to duplicate the whole chat surface). Access rule: board members
   always, plus any viewer of a `PUBLIC` board.
3. ✅ `reaction-bar` on stop cards, board header, comments and chat messages: count chips, 6-emoji
   picker, optimistic toggle across cached batches, live counts over sockets, and a "who reacted"
   sheet (long-press a count chip).
4. ✅ Board presence avatars exist in the hero and are relayed live (`board:presence` on join/leave,
   never persisted); **canvas cursors are built** — a `board:cursor` relay in `BoardsGateway`
   (throttled to 20 Hz per user), published while a card is dragged **and while merely panning the
   canvas** (world-space pointer, every third frame) and drawn in world space with a name label
   (`board-canvas.tsx`); stale cursors drop after 5 s.
**Exit:** two accounts in one board: message < 300 ms locally, typing indicator, unread pill clears,
reaction appears on the other device in < 500 ms; Redis flush leaves counts correct (rebuild test).

> **Verified over HTTP (smoke, 33 checks):** register → profile edit → follow → board/sections/items →
> cross-day move → canvas coords → section reorder → like/unlike → save + saved list → comment →
> reactions on comment/board/item/chat message → DM create/send/read → board chat → public board read
> without a token → explore → notifications. `targetId` accepts numeric chat-message ids.

### Phase 4 — Wanderlog parity inside the editors (est. 8–10 days)

Evidence-led, in this order:

1. **Typed blocks:** `RESERVATION` (flight/hotel/train/rental with `metadata`), `EXPENSE`
   (`BlockExpenseItem` + budget roll-up per day/trip), `CHECKLIST` (`TripPlanChecklistBlockView`),
   per-item **time** (`TripPlanTimeBadge`) and duration. — ✅ typed blocks + per-item time are built
   (`metadata` on `board_items`, `item-form-modal.tsx`, `stop-card.tsx`), the budget roll-up shows
   a per-day and a trip total (`expenseTotals` in `board-display.ts`) and a **per-category
   breakdown** (`expenseBreakdown` + `components/board/budget-sheet.tsx`).
2. **Section actions:** collapse ✅, color ✅, insert day before/after ✅, **duplicate a day with all
   of its stops** ✅ (`POST /boards/:id/sections/:sectionId/duplicate`) and ✅ **copy a day into
   another board** (`POST /boards/:id/sections/:sectionId/copy-to-board` — the source board keeps the
   day; mobile: day header → "Copy to another board" picker, web: the same action in the section
   header).
3. **Map ↔ day:** ✅ "add to day" from a pin (`explore.tsx` → "Save to day"), ✅ "open in map" from a
   card (`stop-action-sheet.tsx` → "Show on board map") and ✅ **adding a new place straight from the
   board's own map screen** (`board/[id]/map.tsx` — Places search → "Add to Day N").
4. **Multi-select + batch move/copy** ✅ — `PATCH /boards/:id/items/batch` (one transaction, one
   `items:moved` broadcast) with a select mode in the itinerary editor: move N stops to a day, copy
   N stops to a day, delete N stops.
5. **Autofill day / route optimize** — later; needs direction matrix caching (P6 in
   `WANDERLOG_BUILD_PLAN.md`).
**Exit:** an itinerary with a flight, a hotel, two expenses and a checklist per day renders and edits in
both editors; totals match a hand-computed sum; all new strings in `MESSAGES`/`UI_MESSAGES`.

### Phase 5 — Polish, tours, parity (est. 5 days)

- ✅ Reactions/chat/editor empty states and **first-run tips** (Wanderlog pattern, `REA_FINDINGS.md §4`)
  — `lib/tips-store.ts` (AsyncStorage, one tip per install) + `components/board/first-run-tip.tsx`:
  "add a day", "add your first stop", "arrange the canvas" and "open the trip room".
- ✅ Analytics events named after `analytics_events.txt` (`clickRearrangeSections`,
  `clickMenuMoveBlock`, `clickReactionButton`, …) — `mobile/src/lib/analytics.ts` holds the
  ~50-name catalogue with a pluggable sink; the board, map, chat, comment, reaction, auth and
  discovery flows call it.
- Web: ✅ read-only board surface by product decision (2026-11-26) — the web app browses, likes,
  saves, copies, chats and manages members, but **does not edit boards**. The itinerary/canvas
  editor and its write-endpoint client were removed (`web/components/board-editor.tsx`,
  `web/lib/board-edit.ts` → `web/lib/boards.ts`, board-level CRUD only). What remains:
  ✅ read-only canvas viewer (`web/components/board-canvas-viewer.tsx` — pan/zoom, day frames,
  cards) and ✅ read-only typed blocks (booking / expense / checklist with metadata) plus the
  per-item date + time on each stop card.
- ✅ Offline read-through cache for the last board — `PersistQueryClientProvider` +
  `lib/query-persister.ts` (AsyncStorage, session queries excluded).

---

## 6. Risks & mitigations

| Risk | Mitigation |
|---|---|
| Gesture conflicts (canvas pan vs node drag vs sheet) | One `GestureDetector` per layer, explicit `blocksExternalGesture` / `simultaneousWithExternalGesture`; node gestures use `activateAfterLongPress` only where needed; test on Android first (worst case). |
| Canvas perf on mid-range Android | Node cap, image downscale, no Skia scene, commit-on-end, JS-only active node; measure with Perfetto each PR. |
| Schema churn while both editors use one table | Nullable geometry + `sectionId`; service-level validation per `boardType`; migration is additive. |
| Realtime event storms during drag | 80 ms server coalescing + 10 Hz client throttle; cursors throttled 50 ms and never persisted. |
| Reactions/likes duplication | Reactions are a superset of likes; board like stays as-is (counters module) — do **not** migrate likes into reactions, they drive different feeds/caches. |
| Image storage is local disk (`uploads/`) | Move to R2/S3 before the canvas ships to users; the endpoint contract is unchanged (`uploads.controller.ts` header comment). |
| Scope: canvas can absorb months | Phase 2 is explicitly v1 (move/resize/rotate/z-order/crop); connectors, groups, auto-layout, vector drawing, comments pinned to coordinates are **out**. |

---

## 7. Explicitly out of scope

- CRDT/OT; real-time cursors stay ephemeral, edits stay last-write-wins (`features.md`).
- Wanderlog's email/Gmail import, affiliate deals, flight status, price drops, SEO guides, 30 locales.
- Rich text / Quill-equivalent in canvas text nodes (plain text v1).
- Server-side version history (local undo only).
- AI generation inside the canvas (separate roadmap item, `WANDERLOG_BUILD_PLAN.md P7`).

---

## 8. Verification protocol (every phase)

```bash
# backend
cd backend && pnpm lint && pnpm build && pnpm test
# mobile
cd mobile && pnpm exec tsc --noEmit && pnpm exec eslint . && npx expo export --platform android
```

- New backend routes: unit tests for permission (VIEWER rejected), validation (foreign section,
  out-of-range geometry), and idempotency (reaction toggle).
- Boot-smoke the changed routes with `curl` against a seeded board (as done for `/places/details`).
- Two-device walkthrough script (kept in `testing.md`):
  1. A creates 3 days; B sees them appear without reload.
  2. A drags a stop across days; B sees it land in the right day, right order.
  3. A opens Canvas, moves 5 cards; B sees positions converge after the gesture ends.
  4. B reacts to a stop; A sees the chip; counts survive a backend restart (Postgres truth).
  5. B sends a chat message; A gets it in the trip-room pill while editing.
- Record perf numbers in the PR; do not claim a speedup without them.

---

## 9. Sequence summary

```
Phase 1  fix editor (move endpoint, one list, optimistic, no shader/entrance in rows)
   └─► Phase 2  canvas v1 (geometry schema, batch writes, selection, undo)
          └─► Phase 3  trip room (chat + reactions + presence + cursors)
                 └─► Phase 4  typed blocks (reservation/expense/checklist/time, move/copy, map)
                        └─► Phase 5  polish, analytics, web parity, offline
```

Dependency notes: Phase 3's `reactions` table is independent of Phases 1–2 and can run in parallel by a
second contributor; Phase 4 typed blocks depend on canvas `metadata` so they should land after Phase 2's
migration. Phase 5 analytics must be last so event names match the shipped UI.

---

## 10. Proposed `features.md` deltas (needs your confirmation)

| Feature | Now | Proposed | Why |
|---|---|---|---|
| Move item between sections | Could | **Must** | Wanderlog treats it as core and our editor currently cannot do it at all (B1). |
| Freeform canvas editor | not listed | **Should** | Differentiator; reuses place data, no new content type. |
| Reactions (items/comments/messages) | not listed | **Should** | Direct evidence (`ReactionSelector`, `ReactionsBottomSheet`); cheap with one table. |
| Board chat room | Must (chat) | keep | Already exists as `conversations(type=BOARD)`; only UI + reactions missing. |
| Expense / checklist blocks | Could / not listed | **Should** (Phase 4) | Wanderlog's retention features; `metadata` makes them cheap. |
| Version history | Won't | keep Won't | Local canvas undo only. |
