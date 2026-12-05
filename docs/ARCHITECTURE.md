# Outcasts architecture

```mermaid
flowchart LR
  Web[Next.js web] --> Main[NestJS API and Socket.IO]
  Expo[Expo app] --> Main
  Cap[Capacitor demo] --> Web
  Main --> AppDB[(Application PostgreSQL)]
  Main --> Redis[(Upstash Redis)]
  Main --> Mail[Resend]
  Main --> Places[Places API]
  Places --> Catalog[(Catalog PostgreSQL)]
  Places --> Memory[Bounded process cache]
  Places --> Storage[R2 media]
  Main --> Storage
```

The independent catalog and its main API read and admin proxies run alongside the legacy Google/OSM routes. Catalog edits, photo metadata attaches/detaches and audit records commit together in the Places database; binary media remains owned by the reviewed R2 publishing CLI. The R2 publishing CLI is implemented and live storage configuration is pending. Public board images and avatars currently use local disk. The Capacitor demo (`capacitor/`, app id `app.outcasts.demo`) wraps the hosted web app rather than a static export, because public board pages, image optimization and auth cookies are server-rendered. Its WebView accepts one HTTPS origin, refuses cleartext and mixed content, hands external navigation (Google sign-in, links) to the system browser and keeps the Android back button on WebView history. Web and mobile call the main API for membership and admin checks. Service credentials stay on the server. Public web pages can server-render discovery and board metadata. Authenticated workspace data is fetched per request or per session.

## Boards and collaboration

`backend/src/db/schema.ts` and `backend/drizzle/` define the application store. Keep existing migrations, sections, typed item metadata and geometry. `packages/board-schema/src` supplies platform-independent validation, geometry and operations. Keep the database rows and existing DTOs compatible with older items. Use transactions for reorder, cross-day move, invites and multi-item operations.

JWT handshake auth, role-aware room joins and service-layer permissions stay in `backend/src/boards` and `backend/src/common/ws`. REST commits the authoritative write and publishes a scoped event afterward. Board presence is derived from connected room members, so room acknowledgment and reconnection work when Redis is unavailable. Private changes emit invalidations and read protected data through REST. Canvas events share geometry only. PostgreSQL remains authoritative for boards, chat, likes and saves. Redis still accelerates cache, rate limits and counters with versioned keys and reconciliation.

Board roles retain their stored values. Admins manage the trip lifecycle and access, Members edit trip content and Viewers read it. Planning writes lock the board row and recheck permissions and `completed_at` inside the write transaction. Completion uses the same lock, revokes outstanding invitations and keeps the saved plan available for reads and duplication. Creation, duplication and accepted board invitations update the trip chat membership in the same transaction as board membership.

Each destination is an existing board item with a unique item ID, an optional catalog ID and a stable snapshot. Scheduled days use ordered board sections. The local calendar starts at `boards.start_date` and advances by calendar days. A reserved section holds unscheduled items. Relative moves lock the board and verify the expected source position. Canvas mutations compare the expected coordinates inside the transaction. Web and Expo derive numbered visits and directional edges from the same shared functions. Each user stores their own viewport on their current device.

Itinerary revisions store a deterministic schedule and a source fingerprint. Generation has a nonmutating preview and an apply step with revision checks. Edits preserve manual entries on refresh. Public presentation is a selected snapshot accessed by a revocable random token, stored only as a hash in PostgreSQL. Private or archived boards cannot publish live links. Budget and expense writes use board membership and transactions. Money is recorded in integer minor units, and currency conversion uses an explicit decimal rate and timestamp. Derived settlement suggestions have no payment integration.

## Auth, chat and media

Preserve 15-minute JWT access tokens, hashed rotating seven-day refresh tokens, and existing Passport Google OAuth. Verify origin/cookie settings against the actual staging domains. Web uses in-memory access tokens plus httpOnly refresh cookies. Native uses SecureStore. Enforce communications membership in each read, send and receipt operation. Retain cursor pagination and redis-backed presence; use authoritative history on reconnect.

One trip conversation follows the current board roster, including on public boards. Standalone groups keep their own members. In-app invitations address individual users, even when an admin selects an existing group as the source roster. A recipient's acceptance and new access commit together. Polls reuse the message timeline, with one vote row per message and traveler. Current members can change votes. Readers see aggregate counts and their own choice.

The current mobile inbox remains tabbed. Conversation routes use a full-height stack with hidden native header, an inverted cursor-paginated list, a fixed safe-area composer, iOS keyboard avoidance and Android resize. Scope live items to the active conversation, preserve failed drafts, and keep per-message reactions inline. Native keyboard and navigation behavior still require device verification.

Web and Expo open the Board workspace first, with Itinerary, Budget and Map tabs. Expo uses existing Gesture Handler, Reanimated and SVG for the spatial board and keeps its drag reorder screen for typed stops and cross-day moves. Web uses React Flow. Both edit the same persisted board records. Expo controls use `AppSheet` and its print flow uses Expo Print with the read-only presentation contract.

Use server-generated R2 keys, verified MIME and dimensions, size limits and membership checks for uploads and private media. Strip metadata where appropriate. Store published place images and attribution independently of private attachments. Log request IDs and internal status without passwords, JWTs, OAuth tokens or reset/invite secrets.

New chat image sends return 410. Previously sent images remain in private R2 or the private sibling of `UPLOAD_DIR` during local development. History exposes image availability and the API proxies bytes after checking current conversation membership. A reviewed retention and orphan reconciliation policy remains a deployment task.

## Migrations

Use additive checked-in migrations and separate migration credentials for each database. Main migration 0012 adds a nullable place category snapshot. Migration 0013 adds hashed board invitations. Migration 0014 adds optional client message IDs. Migration 0015 adds nullable chat-image metadata. Migration 0016 adds the operator-curated board/trip taxonomy plus a nullable `boards.category_id` (`ON DELETE SET NULL`), seeded with eight starter themes. Migration 0017 adds nullable `boards.archived_at`: an archived board keeps its days, stops and chat but is filtered out of Explore, search, following, public profiles and anonymous reads, while owners and collaborators retain access. Places migration 0000 creates the catalog and 0001 adds transactional operator audit. Board items retain snapshots so historical boards survive catalog edits, unpublishing and outages. Backfill new required taxonomy fields before enforcement.

Main migration 0019 adds profile banners and place reviews. Migration 0020 stores cover attribution, currency and reminders. Trip creation commits the board, owner, selected editors and generated days together. The reminder worker claims due departures and inserts in-app notifications in one database statement.

Main migration 0021 adds visit fields, day notes, accommodation, an indexed unscheduled section, itinerary revisions, share snapshots, budget settings and expenses. Its additive backfill fills missing itinerary days and canvas coordinates. Legacy typed expense blocks retain their data. They stay outside the new ledger until a traveler explicitly records them as ledger expenses.

Main migration 0022 adds completion timestamps, recipient-bound in-app invitations and chat poll votes. It creates and populates missing trip rooms while preserving existing room IDs and read cursors. Check for duplicate trip rooms before staging the unique board room index.

The route endpoint checks board access and caches results by mode and ordered geographic coordinates. Map views use dashed schematic connections where route data is unavailable. Corridor search uses measured road geometry. Recommendations use the catalog and trip locality, with current place IDs excluded. Journal entries use typed NOTE metadata and existing item permissions.
