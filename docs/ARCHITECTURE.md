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

JWT handshake auth, role-aware room joins and service-layer permissions stay in `backend/src/boards` and `backend/src/common/ws`. REST commits the authoritative write and publishes a scoped event afterward. Clients optimistically update when rollback is safe, consume canonical responses, ignore stale changes, and refetch once after a successful rejoin. Serializing writes from one client plus existing timestamps/revisions is sufficient for the MVP. Throttle cursor/presence traffic, evict revoked members, and keep room events scoped by resource. PostgreSQL remains authoritative for boards, chat, likes and saves. Preserve Redis TTLs, versioned feed keys, and reconciliation/fallback.

## Auth, chat and media

Preserve 15-minute JWT access tokens, hashed rotating seven-day refresh tokens, and existing Passport Google OAuth. Verify origin/cookie settings against the actual staging domains. Web uses in-memory access tokens plus httpOnly refresh cookies. Native uses SecureStore. Enforce communications membership in each read, send and receipt operation. Retain cursor pagination and redis-backed presence; use authoritative history on reconnect.

The current mobile inbox remains tabbed. Conversation routes use a full-height stack with hidden native header, an inverted cursor-paginated list, a fixed safe-area composer, iOS keyboard avoidance and Android resize. Scope live items to the active conversation, preserve failed drafts, and keep per-message reactions inline. Native keyboard and navigation behavior still require device verification.

The native board route opens a selected-day grid for editors and owners. The existing reorder screen handles cross-day moves and typed stops. The grid reads the same board query as the reorder screen and map, and opens the existing place editor with a catalog snapshot. The catalog remains behind the main API. New native boards use the itinerary view. Existing freeform records retain their board type and saved layout data for post-MVP canvas work.

Use server-generated R2 keys, verified MIME and dimensions, size limits and membership checks for uploads and private media. Strip metadata where appropriate. Store published place images and attribution independently of private attachments. Log request IDs and internal status without passwords, JWTs, OAuth tokens or reset/invite secrets.

New chat image sends return 410. Previously sent images remain in private R2 or the private sibling of `UPLOAD_DIR` during local development. History exposes image availability and the API proxies bytes after checking current conversation membership. A reviewed retention and orphan reconciliation policy remains a deployment task.

## Migrations

Use additive checked-in migrations and separate migration credentials for each database. Main migration 0012 adds a nullable place category snapshot. Migration 0013 adds hashed board invitations. Migration 0014 adds optional client message IDs. Migration 0015 adds nullable chat-image metadata. Migration 0016 adds the operator-curated board/trip taxonomy plus a nullable `boards.category_id` (`ON DELETE SET NULL`), seeded with eight starter themes. Migration 0017 adds nullable `boards.archived_at`: an archived board keeps its days, stops and chat but is filtered out of Explore, search, following, public profiles and anonymous reads, while owners and collaborators retain access. Places migration 0000 creates the catalog and 0001 adds transactional operator audit. Board items retain snapshots so historical boards survive catalog edits, unpublishing and outages. Backfill new required taxonomy fields before enforcement.

Main migration 0019 adds profile banners and place reviews. Migration 0020 stores cover attribution, currency and reminders. Trip creation commits the board, owner, selected editors and generated days together. The reminder worker claims due departures and inserts in-app notifications in one database statement.

The native day grid persists drag order through the existing item reorder endpoint. The driving endpoint checks board access before sending ordered day coordinates to a configured OSRM server. Route corridor search filters catalog candidates against the road geometry. Journal entries use typed NOTE metadata and existing item permissions.
