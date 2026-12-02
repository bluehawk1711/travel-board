# Outscout — App Flow & Information Architecture

**Source:** product wireframes and IA notes supplied November 2026 (four photographed
pages), the Outscout identity sheet, and the shipped code in `mobile/`, `web/`.
**Purpose:** one place to check "where does a screen belong, what does it do, and does
our build already cover it". Anything marked **Gap** is not shipped yet.

---

## 1. Product in one line

Outscout is a social travel planner: **discover** boards and places, **plan** an
itinerary (or a freeform canvas) together, and **go** — with the trip chat holding
the group, the shortlist and the reservations in one room.

Tagline: **Discover · Plan · Go Together.**

---

## 2. Primary navigation

| Tab | Purpose | Route (mobile) |
|---|---|---|
| Home | Inspiration feed: public boards, people you follow, highlighted posts | `(tabs)/index.tsx` |
| Explore | Search + filters + map discovery + curated collections | `(tabs)/explore.tsx`, `search.tsx` |
| Create | New board / new stop (FAB) | board form |
| Chat | Trip rooms and DMs | `(tabs)/chat/index.tsx` |
| Profile | Your boards, saved boards, followers | `(tabs)/profile.tsx` |

Board surfaces live outside the tabs: `board/[id]` (viewer + itinerary editor),
`board/[id]/canvas` (freeform), `board/[id]/map`, `board/edit`, `chat/[id]`.

---

## 3. Home

Wireframe intent:

1. **Inspirations / boards** — a masonry of public boards.
2. **Following** — boards from people and boards you follow (separate tab).
3. **Highlighted posts** — editor picks / trending.

What a user can do on Home:

- see other people's boards and single posts,
- open the place from the post's location (post → place detail → map),
- **like, save, comment**,
- **share**, and **place into a board**.

Implementation status:

- Feed scopes (`inspiration`, `following`, `trending`) exist and are cached in Redis.
- Like/save/comment/share exist (board detail + feed cards).
- Post → place → map: **partially** — board items open the map, but a feed post is a
  board, not an individual place. **Gap:** single-place posts as a first-class object.
- "Place into a board" exists as *Copy board* and *Save to board*, not as "add this
  place to my day". **Gap:** add-to-day from a feed card (one tap).

---

## 4. Explore / Search

### 4.1 Layout

```
┌ Search bar ──────────────────────────────┐
│ Recent searches                          │
│ Suggestions (people, boards, categories) │
│ Curated collections                      │
│ Popular places (photo cards)             │
│ Map toggle                               │
└──────────────────────────────────────────┘
```

Wireframe detail:

1. **Photo cover** — the result/collection hero image.
2. **Introduction** — a short paragraph for a place or collection.
3. **Category** — cafe, food, shopping, attraction, nature, nightlife, stay.
4. **Filters** — see §4.2.
5. **Popular places** — ranked list for the destination.
6. **Curated collections / scout boards** — editor-made lists ("Weekend in Jaipur").
7. **See on map** — coordinates for the place/collection.

### 4.2 Filter taxonomy (from the notes)

| Filter | Options |
|---|---|
| Rating | 3+, 4+, 5+ |
| Price | Budget, moderate (premium later) |
| Distance | Nearby, within 5 km |
| Place type | Indoor, outdoor, rooftop, … |
| Open status | Open now |
| Best for | Dinner, lunch, coffee, … |
| Popular | Popular places only |

While typing, the search page shows: **recent searches**, **suggestions**
(categories such as cafes, restaurants, attractions, tourist spots), **scout boards**,
and a **filters → category** shortcut (cafe, food, shopping).

Implementation status:

- Search bar, recent searches (local + server), category chips, map toggle and place
  detail sheet are shipped (`explore.tsx`, `places` module).
- Filters shipped: **distance/region bias**, **open now** (derived from hours), **type
  chips**, **sort (trending / newest)**.
- **Gap:** rating threshold, price band, indoor/outdoor/rooftop taxonomy, "best for",
  and curated/scout collections as a first-class table. The DTOs and the provider
  payload already carry rating and price level, so these are UI + query params, not
  new data.

### 4.3 Search rules

- Places calls are billed: every search is cached 24 h server-side (see
  `MAP_AND_PLACES_PROVIDERS.md`).
- Typing is debounced; identical queries are deduped in React Query.
- Empty results offer manual place entry (`Add manually`).

---

## 5. Board (the core object)

Two editors over one data model (`boards → sections → items`):

### 5.1 Itinerary editor (`boardType = ITINERARY`)

- Days = `board_sections`; stops = `board_items` ordered by `position`.
- One draggable list: day headers and stop cards; long-press a card to drag.
- Cross-day moves go through `PATCH /boards/items/:itemId/move` (renumbers both days
  in one transaction). Drop inside another day's header/body moves it there.
- Card actions: edit, move to day, copy to day, open in Maps, share, delete.
- Day actions: rename, colour, collapse, insert day before/after, move up/down or drag.
- Typed blocks: place, note, image, link, booking (`RESERVATION`), expense, checklist;
  per-item start time and budget roll-up.

### 5.2 Canvas editor (`boardType = FREEFORM`)

- Pan + pinch viewport (0.4×–2.2×), 8 px snap grid, zoom-to-fit.
- Day frames are the canvas counterpart of sections: dragging a frame carries its
  stops; dropping a card inside a frame sets its `sectionId` (bridges both editors).
- Cards: drag, resize, rotate, z-order (front/back), duplicate, delete.
- Local undo/redo (20 steps) for moves, z-order and frame drags.
- Radial add menu: Place, Note, Image, Day — created at the viewport centre, inside
  the frame under that point when there is one.

### 5.3 Map ↔ day loop

- Board map: every located stop; tapping a pin opens a card; "open in map" from a
  stop focuses its pin; "add to day" from the map pin sheet inserts the place.
- `?day=<id>` on the board screen opens that day.

---

## 6. Trip room (chat)

- One `conversation` per board (`type = BOARD`, `boardId`), plus DMs and groups.
- Reachable from the board FAB and the chat tab; unread badge on both.
- Message send is REST + WebSocket broadcast; typing indicators, read receipts,
  reactions, and board **mentions** (`@` → pick a board → tappable chip).
- Composer sits above the keyboard (KeyboardAvoidingView on Android `height`, iOS
  `padding`).

---

## 7. Identity & colour

See `BRAND_IDENTITY.md`. Every surface (mobile, web, admin) reads the same tokens from
`shared/index.ts` (`THEME.colors`, `BRAND_COLORS`, `APP`).

---

## 8. Screen → code map

| Screen | File |
|---|---|
| Home feed | `mobile/src/app/(tabs)/index.tsx` |
| Explore / map discovery | `mobile/src/app/(tabs)/explore.tsx`, `components/place-map.tsx` |
| Search | `mobile/src/app/(tabs)/search.tsx` |
| Board viewer + itinerary editor | `mobile/src/app/board/[id].tsx` |
| Canvas editor | `mobile/src/components/board/board-canvas.tsx` |
| Board map | `mobile/src/app/board/[id]/map.tsx` |
| Chat list / room | `mobile/src/app/(tabs)/chat/index.tsx`, `mobile/src/app/chat/[id].tsx` |
| Public web feed/board | `web/app/(public routes)` |
| Admin | `web/app/admin` |

---

## 9. Open gaps (ordered)

1. Rating / price / indoor-outdoor filters on Explore (data already returned).
2. Curated collections ("scout boards") as a table + editor + feed entry.
3. Single-place posts on Home and "add to day" from a feed card.
4. Board mention notifications (mention is stored and rendered; no push yet).
5. Web parity for the canvas (read-only viewer first).
