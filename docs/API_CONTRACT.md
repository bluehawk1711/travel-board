# API contract

`GET /explore/banners` serves up to 12 active mobile discovery banners in display order. The staff-only `/admin/discovery-banners` routes control the photo URL, copy, destination, icon, display position and published status. Changes are recorded in the main administration audit log. Main migration `0018_discovery_banners` adds banner storage.

Main NestJS API is the public entry point. The code and Swagger decorators in `backend/src` are definitive for existing DTOs. Errors come from `backend/src/common/messages.ts`. Use normal HTTP status codes, ISO timestamps, stable opaque IDs, AbortSignal for client lookups, and bounded pagination.

| Current endpoints | Notes |
|---|---|
| `GET /health`, `/auth/register`, `/auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/me` | JWT and cookie transport. Register/login/refresh/logout are POST. |
| `/auth/google`, `/auth/google/callback`, `POST /auth/google/mobile`, `POST /auth/forgot-password`, `POST /auth/reset-password` | Google redirect and token exchange, hashed password reset. |
| `PATCH /users/me`, `GET /users/:id`, `/users/me/settings`, `POST /uploads/image` | Public profile is flat and profile writes return `{ user }`. Upload accepts one multipart image file and returns a URL after checking file content. |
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

`POST /chat/conversations/:conversationId/images` accepts multipart `file`, required UUIDv4 `clientId`, and optional `body` caption. The maximum attachment size is 5 MiB. Accepted image bytes are JPEG, PNG, WebP or GIF. Message, history and socket payloads expose `hasImage`. Fetch the bytes from `GET /chat/conversations/:conversationId/messages/:messageId/image` with the existing session. The response is private and non-cacheable. Every upload and read checks current membership, including current board visibility for board chat.

## Catalog contract

The Places API exposes `GET /places`, `/places/search`, `/places/autocomplete`, `/places/nearby`, `/places/featured`, `/places/:id`, `/places/:id/photos`, `/cities`, `/cities/:slug`, `/states`, `/countries`, `/categories`, `/health` and `/ready`. List routes return `{ items, nextOffset }` with stable sorting. Filters include locality, category, viewport bounds and destination bias. Nearby takes `lat`, `lng` and optional `radius` in meters. Public reads include only active geographic metadata and published places. Catalog health distinguishes process liveness from usable database and schema.

Clients use the main API at `/places/catalog`. Its catalog list is the prefix itself. Search, autocomplete, nearby, featured and geography use matching suffixes. Read place details at `/places/catalog/places/:id` and photos at `/places/catalog/places/:id/photos`. Upstream errors resolve to a gateway-level response.

Admin endpoints use `GET` or `POST /admin/places-catalog/:resource` and `PATCH /admin/places-catalog/:resource/:id`. Resources are `countries`, `states`, `cities`, `categories` and `places`. Writes wrap fields in `{ record }`. The main API safeguards `GET /admin/places-catalog/health`, `/audit` and `/import-report` along with the write routes. The owning service records successful changes in its catalog database transaction and clears stale public read entries after commit. `GET /admin/places-catalog/import-report` returns published, draft, photo and geography totals plus up to ten published places missing a primary photo.

Staff use `GET /admin/places-catalog/places/:id/photos` to inspect original sources, creator, license, dimensions and file size, including photos on drafts. `PATCH /admin/places-catalog/places/:id/photos/:photoId` accepts `{ record }` with supported attribution fields or `makePrimary: true`. `POST /admin/places-catalog/places/:id/photos` attaches metadata for an already-published public https object, with `{ record }` containing `publicUrl`, `sourceUrl`, `creator`, `licenseId`, `licenseUrl`, `attribution`, `width`, `height`, `sizeBytes` and optional `makePrimary`. `DELETE /admin/places-catalog/places/:id/photos/:photoId` detaches the photo and clears the cover if it was primary; stored objects are untouched. Primary selection, attach and detach update the place cover in the same transaction as the audit entry. Binary import stays with the reviewed import pipeline.
