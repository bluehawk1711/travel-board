# API contract

`GET /explore/banners` serves up to 12 active mobile discovery banners in display order. The staff-only `/admin/discovery-banners` routes control the photo URL, copy, destination, icon, display position and published status. Changes are recorded in the main administration audit log. Main migration `0018_discovery_banners` adds banner storage.

Main NestJS API is the public entry point. The code and Swagger decorators in `backend/src` are definitive for existing DTOs. Errors come from `backend/src/common/messages.ts`. Use normal HTTP status codes, ISO timestamps, stable opaque IDs, AbortSignal for client lookups, and bounded pagination.

| Current endpoints | Notes |
|---|---|
| `GET /health`, `/auth/register`, `/auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/me` | JWT and cookie transport. Register/login/refresh/logout are POST. |
| `/auth/google`, `/auth/google/callback`, `POST /auth/google/mobile`, `POST /auth/forgot-password`, `POST /auth/reset-password` | Google redirect and token exchange, hashed password reset. |
| `PATCH /users/me`, `GET /users/:id`, `/users/me/settings`, `POST /uploads/image` | Public profile is flat and profile writes return `{ user }`. Both expose nullable `bannerUrl`. Upload accepts one multipart image file and returns a relative URL after checking file content. Clients resolve it against the API origin before saving a profile banner. |
| `POST /users/me/delete-account` | Signed-in account confirms its email address. Password accounts also supply their current password. Deletes account and owned boards, revokes access and returns `{ deleted }`. |
| `/boards`, `/boards/mine`, `/boards/saved`, `/boards/:id` and nested `sections`, `items`, `members` | Section/item mutations return entities as defined by the DTO. Keep old clients and typed block payloads compatible. `PATCH /boards/:id` accepts `{ archived: boolean }`: `true` sets `archivedAt`, `false` clears it; archived boards return `archivedAt` and are only readable by their members. |
| `POST /boards/:id/invitations`, `POST /boards/invitations/accept` | Owner sends `{ email, role }` by transactional email. Acceptance uses `{ token }` for a signed-in account with the matching email. Tokens expire in seven days and are single-use. |
| Board payloads | Create/update accept an optional `categoryId` (UUID). Board detail and feed rows return `category: { id, name, slug, icon, color } | null`. `null` clears the theme. |
| `GET /board-categories` | Public list of active board/trip themes (`slug`, `name`, `description`, `icon`, `color`, `displayOrder`), sorted by display order. |
| `/admin/board-categories`, `/admin/board-categories/:id` | Staff-only taxonomy list, create, update and delete. Deletes null the reference on existing boards; every write bumps the explore feed version. |
| `/explore`, `/explore/following`, `/boards/:id/like`, `/boards/:id/save` | Scope discovery and public metadata to accessible boards. `GET /explore` accepts `?category=<slug>`; unknown or hidden themes return an empty feed. |
| `/chat`, `/notifications`, `/admin`, `/board-reports` | Respect existing membership, current-user and admin guards. |
| `GET /places/search?q=`, `GET /places/details?placeId=`, `GET /places/photo?name=` | Existing provider-independent list/detail shape and photo stream. Keep legacy IDs supported. |

Socket contract stays on Socket.IO. Use JWT handshake auth. Board clients join with `board:join` and consume `board:change` and `board:presence`. Chat clients join through `conversation:join` and consume `message:new`, `conversation:read` and `user:typing`. Check the gateway DTO, acknowledgments and event shape before adding event variants. Expired tokens must refresh through the existing session flow before reconnecting.

Message sends accept an optional UUID `clientId` with `body`. Repeating a send with the same sender, conversation, ID and text returns the existing message. Reusing the ID for different content returns a conflict. Read cursors advance monotonically and must identify a message in the same conversation.

New uploads to `POST /chat/conversations/:conversationId/images` return 410. History retains `hasImage` for stored images. Conversation members can fetch existing bytes from `GET /chat/conversations/:conversationId/messages/:messageId/image`. Reads check current membership. The response is private and non-cacheable.

## Collaboration and polls

Board API roles retain `OWNER`, `EDITOR` and `VIEWER`. Both clients label them Admin, Member and Viewer. Admins control visibility, archive state, board type, base currency, completion, invitations, deletion and public itinerary links. Only the board creator can appoint or remove another Admin, and the creator keeps their role. Members can edit the trip plan, including days, visits, notes, layout, schedule and expenses. Viewers can read member content and participate in trip chat.

| Endpoint | Request and behavior |
|---|---|
| `POST /boards/:id/complete` | Admin records `completedAt` once. Board content, itinerary editing, budget and membership routes return 409 after completion. Outstanding board invitations expire immediately. Trip chat and presentation remain available. Admins retain deletion and public presentation controls. |
| `POST /boards/:id/copy` | A reader with access can copy the trip, days, destination snapshots, notes they can read and layout. The copy is private, editable and owned by the caller. It starts with its own chat and membership. |
| `POST /boards/:id/invitations/members` | Admin sends seven-day in-app invitations with `{ role, userIds }` for manually selected travelers or `{ role, groupId }` for members of a standalone group they belong to. Allowed invite roles are `EDITOR` and `VIEWER`. Existing members and pending invitations are skipped. |
| `POST /boards/:id/invitations` | Admin sends a recipient-bound email invitation with `{ email, role }`. A signed-in recipient redeems it through the existing email link flow. |
| `POST /chat/conversations` | Creates a direct chat or standalone group. A group creator can add up to 49 initial members at creation. |
| `POST /chat/conversations/:id/invitations` | The standalone group creator invites additional users by `{ userIds }`. An active group holds up to 50 members. |
| `GET /invitations`, `POST /invitations/:id/respond` | Signed-in recipients list pending invitations and accept or decline with `{ accept: boolean }`. Accepting a board invitation grants its role and attaches the member to the trip chat in the same transaction. |
| `GET /chat/boards/:id` | Opens the single group chat provisioned for the board. All board members can open it. Public board access alone leaves the chat private. |
| `POST /chat/conversations/:id/polls` | A trip or group member sends `{ question, options, clientId }` with two to six distinct choices. Polls persist as messages and reuse message retry deduplication. |
| `GET /chat/conversations/:id/polls/:messageId`, `PUT /chat/conversations/:id/polls/:messageId/vote` | Read counts and one's own choice or submit `{ option }` using a zero-based choice index. A new selection replaces that traveler's previous vote. |

Chat history embeds `poll` with `options: { label, votes }[]` and `myVote`. Socket events carry `invitation:changed`, `conversation:changed` and `poll:changed` to authorized user rooms. Clients reload the affected records or refetch after reconnect. Poll totals omit individual voters.

## Trip setup and driving

Board create and update accept `startDate`, `endDate`, `currency`, `reminderDays` (0–90 or null), `coverImageUrl` and `coverCredit` (`attribution`, `sourceUrl`, `licenseUrl`). Creation can select up to 12 existing users in `memberIds` and set `dayCount` from 1 to 60 for itinerary boards. Selected users become Members and receive access to the trip chat. Shortening a trip moves affected stops and day notes to its reserved Unscheduled section. Active trips create a `TRIP_REMINDER` in-app notification once per departure for members with notifications enabled.

`GET /boards/:id/sections/:dayId/drive?mode=driving` returns a route status and, when ready, distance in meters, duration in seconds, coordinates and ordered legs. `walking` and `cycling` use their configured providers. Unconfigured modes return an unavailable status. Responses require normal board access and are private and non-cacheable. `GET /boards/:id/sections/:dayId/drive/places?radiusKm=5&q=` searches published catalog places within 2, 5 or 10 km of the road geometry.

Journal entries are board notes with `metadata.kind = JOURNAL`. The metadata supports photos, tags, mood, observed weather and optional `stopId`. Place address and tags use `metadata.kind = PLACE_DETAILS`. Existing item mutations and permissions apply.

## Travel workspace

The existing app API is the entry point for web, Expo and Capacitor. Board membership grants read access to schedules and budgets. An active board requires Member or Admin access for plan writes. Only an Admin manages public itinerary publication. Calendar dates use `YYYY-MM-DD` and scheduled clock times use local `HH:MM`.

| Endpoint | Request and behavior |
|---|---|
| `POST /boards/:id/items`, `PATCH /boards/items/:itemId` | Use the existing item payload with optional `visit` fields for city/country, duration, estimated cost in board-currency minor units, status, notes, opening hours, arrival lock and photo credit. Explicit `sectionId: null` on create saves to Unscheduled. Each visit gets a new item ID. |
| `PATCH /boards/items/:itemId/move` | `sectionId` (nullable), optional `beforeId`, and optional `expectedSectionId` and `expectedPosition` for revision checking. The server moves and renumbers affected sections atomically. Geometry is kept. |
| `PATCH /boards/:id/canvas/nodes` | Up to 100 geometry patches with item ID, world-space position and optional `expectedX` and `expectedY`. Each patch supplies a geometry change. The transaction rejects stale writes with 409 and applies the batch together. |
| `GET /boards/:id/itinerary` | Returns `{ plan, settings, revision, sourceRevision, outdated }` for trip members. |
| `POST /boards/:id/itinerary/preview`, `PUT /boards/:id/itinerary` | Send `{ settings, revision, sourceRevision, dayId?, replaceManual? }`. Preview returns the plan and scheduling warnings. Apply persists the new revision and any selected visit assignments. |
| `PATCH /boards/:id/itinerary` | Send `{ revision, entry }` or `{ revision, removeId }` to edit the saved plan. Stale revisions return 409. |
| `GET /boards/:id/presentation` | Member-only read-only presentation document for print, PDF or sharing a local copy. |
| `GET`, `POST`, `DELETE /boards/:id/itinerary/share` | Owner reads publication time, creates or replaces the token, or revokes it. The publish body selects `{ notes, travelers, budget, map }`. Publishing requires a public, active board. |
| `GET /itineraries/:token` | Public, non-cacheable read-only projection. Unknown and revoked tokens return 404. |
| `GET`, `PUT /boards/:id/budget` | Read settings, travelers, expenses and summaries. Configure base currency, total, daily and category limits and traveler count. Amounts use integer minor units. |
| `POST /boards/:id/budget/expenses`, `PATCH` and `DELETE /boards/:id/budget/expenses/:expenseId` | Manage one planned or actual expense. Use an explicit positive exchange rate for foreign currency. Send `participantIds` for an equal split or `shares` for custom minor-unit amounts. Updates accept `expectedUpdatedAt` for conflict detection. |

`board:change` carries `itinerary:changed` and `budget:changed` invalidations. `canvas:nodes` carries item IDs and geometry. Clients refetch protected REST data after invalidation or reconnect. Board presence uses active Socket.IO room membership.

## Catalog contract

The Places API exposes `GET /places`, `/places/search`, `/places/autocomplete`, `/places/nearby`, `/places/featured`, `/places/:id`, `/places/:id/photos`, `/cities`, `/cities/:slug`, `/states`, `/countries`, `/categories`, `/health` and `/ready`. List routes return `{ items, nextOffset }` with stable sorting. Filters include locality, category, viewport bounds and destination bias. Nearby takes `lat`, `lng` and optional `radius` in meters. Public reads include only active geographic metadata and published places. Catalog health distinguishes process liveness from usable database and schema.

Clients use the main API at `/places/catalog`. Its catalog list is the prefix itself. Search, autocomplete, nearby, featured and geography use matching suffixes. Read place details at `/places/catalog/places/:id` and photos at `/places/catalog/places/:id/photos`. Upstream errors resolve to a gateway-level response.

During local development, `GET /places/catalog/dev-photos/:file` serves a seed WebP from the configured loopback Places API. Filenames use the form `Q123.webp`. Expo resolves loopback seed photo URLs through the current main API origin, including ngrok. Hosted deployments use the catalog's published HTTPS image URLs.

Place detail includes `tags: string[]` and `openingHours: string | null`. Staff edit comma-delimited tags and verified local visiting times in the catalog admin. Catalog migration `0002_place_visit_details` adds the fields and preserves existing place IDs.

| Visit endpoint under `/places/catalog/places/:id` | Contract |
|---|---|
| `GET /reviews` | Returns `{ items, count, average, own }`. The list contains the 30 most recent reviews, averages include all ratings, and only a signed-in caller receives their own editable review. |
| `PUT /reviews/me` | Signed-in author creates or updates one review per place. Send `rating` from 1 to 5 and optional `body` up to 800 characters. Returns 204. |
| `DELETE /reviews/me` | Signed-in author removes their review. Returns 204. |
| `GET /weather?date=YYYY-MM-DD` | Returns `{ forecast }` with destination-local date, high and low in Celsius, precipitation probability and weather code. Out-of-range and unavailable days return `forecast: null`. A disabled or failing forecast provider returns 503. Forecasts are cached by coordinates on the main API. |

Admin endpoints use `GET` or `POST /admin/places-catalog/:resource` and `PATCH /admin/places-catalog/:resource/:id`. Resources are `countries`, `states`, `cities`, `categories` and `places`. Writes wrap fields in `{ record }`. The main API safeguards `GET /admin/places-catalog/health`, `/audit` and `/import-report` along with the write routes. The owning service records successful changes in its catalog database transaction and clears stale public read entries after commit. `GET /admin/places-catalog/import-report` returns published, draft, photo and geography totals plus up to ten published places missing a primary photo.

Staff use `GET /admin/places-catalog/places/:id/photos` to inspect original sources, creator, license, dimensions and file size, including photos on drafts. `PATCH /admin/places-catalog/places/:id/photos/:photoId` accepts `{ record }` with supported attribution fields or `makePrimary: true`. `POST /admin/places-catalog/places/:id/photos` attaches metadata for an already-published public https object, with `{ record }` containing `publicUrl`, `sourceUrl`, `creator`, `licenseId`, `licenseUrl`, `attribution`, `width`, `height`, `sizeBytes` and optional `makePrimary`. `DELETE /admin/places-catalog/places/:id/photos/:photoId` detaches the photo and clears the cover if it was primary; stored objects are untouched. Primary selection, attach and detach update the place cover in the same transaction as the audit entry. Binary import stays with the reviewed import pipeline.
