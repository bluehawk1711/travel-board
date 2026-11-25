# API Testing

End-to-end smoke test covering every REST route in the NestJS API.

```bash
pnpm --dir backend db:seed     # load the demo dataset
pnpm --dir backend start:dev   # boot the API on :4000
pnpm --dir backend test:api    # run the suite and rewrite this file
```

The suite registers a throwaway account, walks every route, then deletes what it created, so it is safe to re-run. Set `API_URL` to target another host.

## Latest run

| | |
|---|---|
| Base URL | `http://localhost:4000` |
| Ran at | 2026-10-30T11:47:19.615Z |
| Node | v24.21.0 |
| **Result** | **82/82 passed** |

| Group | Checks | Passed |
|---|---|---|
| Health | 1 | 1 |
| Auth | 11 | 11 |
| Users | 6 | 6 |
| Boards | 26 | 26 |
| Canvas | 4 | 4 |
| Reactions | 3 | 3 |
| Comments | 4 | 4 |
| Chat | 8 | 8 |
| Discovery | 4 | 4 |
| Follows | 7 | 7 |
| Notifications | 3 | 3 |
| Push | 1 | 1 |
| Uploads | 3 | 3 |
| Places | 1 | 1 |

## Endpoint coverage

### Health

| Result | Method | Path | Status | Checks |
|---|---|---|---|---|
| PASS | GET | `/` | 200 | API root responds |

### Auth

| Result | Method | Path | Status | Checks |
|---|---|---|---|---|
| PASS | POST | `/auth/register` | 400 | Rejects an invalid registration payload |
| PASS | POST | `/auth/register` | 201 | Registers a new account and returns tokens |
| PASS | POST | `/auth/login` | 401 | Rejects a wrong password |
| PASS | POST | `/auth/login` | 400 | Rejects an empty login body |
| PASS | POST | `/auth/login` | 201 | Logs in with valid credentials |
| PASS | GET | `/auth/me` | 401 | Returns 401 without a token |
| PASS | GET | `/auth/me` | 200 | Returns the current user |
| PASS | POST | `/auth/refresh` | 201 | Rotates the refresh token |
| PASS | POST | `/auth/forgot-password` | 201 | Accepts a password reset request |
| PASS | POST | `/auth/register` | 201 | Registers a second account for the copy test |
| PASS | POST | `/auth/logout` | 201 | Logs out and revokes the refresh token |

### Users

| Result | Method | Path | Status | Checks |
|---|---|---|---|---|
| PASS | GET | `/users/search?q=maya` | 200 | Searches users by name (auth required) |
| PASS | PATCH | `/users/me` | 200 | Updates the own profile |
| PASS | GET | `/users/me/settings` | 200 | Reads own settings |
| PASS | PATCH | `/users/me/settings` | 200 | Updates own settings |
| PASS | GET | `/users/83eb4770-a100-4ba1-a843-22e9289ea5ff` | 200 | Reads a public profile |
| PASS | GET | `/users/83eb4770-a100-4ba1-a843-22e9289ea5ff/boards` | 200 | Lists the public board grid of a user |

### Boards

| Result | Method | Path | Status | Checks |
|---|---|---|---|---|
| PASS | POST | `/boards` | 201 | Creates a board |
| PASS | POST | `/boards` | 400 | Rejects a board with no title |
| PASS | GET | `/boards/mine` | 200 | Lists my boards (bare array) |
| PASS | GET | `/boards/saved` | 200 | Lists saved boards (bare array) |
| PASS | GET | `/boards/9837752f-aa56-43a1-989d-6c606f643c6f` | 200 | Reads one board |
| PASS | PATCH | `/boards/9837752f-aa56-43a1-989d-6c606f643c6f` | 200 | Updates the board |
| PASS | POST | `/boards/9837752f-aa56-43a1-989d-6c606f643c6f/sections` | 201 | Adds a section |
| PASS | PATCH | `/boards/sections/d2a5ec19-604d-4e8c-8a10-aafa57862ad0` | 200 | Renames the section |
| PASS | POST | `/boards/9837752f-aa56-43a1-989d-6c606f643c6f/items` | 201 | Adds a place item to the section |
| PASS | POST | `/boards/9837752f-aa56-43a1-989d-6c606f643c6f/items` | 400 | Rejects an item without sectionId |
| PASS | PATCH | `/boards/items/86b2c7e0-7124-49aa-be33-766ad560e4db` | 200 | Updates the item |
| PASS | PATCH | `/boards/9837752f-aa56-43a1-989d-6c606f643c6f/items/reorder` | 200 | Reorders items within a section |
| PASS | DELETE | `/boards/items/86b2c7e0-7124-49aa-be33-766ad560e4db` | 200 | Deletes the item |
| PASS | PATCH | `/boards/9837752f-aa56-43a1-989d-6c606f643c6f/sections/reorder` | 200 | Reorders sections |
| PASS | GET | `/boards/9837752f-aa56-43a1-989d-6c606f643c6f/members` | 200 | Lists members |
| PASS | POST | `/boards/9837752f-aa56-43a1-989d-6c606f643c6f/members` | 201 | Adds a collaborator by email |
| PASS | PATCH | `/boards/9837752f-aa56-43a1-989d-6c606f643c6f/members/83eb4770-a100-4ba1-a843-22e9289ea5ff` | 200 | Changes the collaborator role |
| PASS | DELETE | `/boards/9837752f-aa56-43a1-989d-6c606f643c6f/members/83eb4770-a100-4ba1-a843-22e9289ea5ff` | 200 | Removes the collaborator |
| PASS | POST | `/boards/9837752f-aa56-43a1-989d-6c606f643c6f/like` | 201 | Likes the board |
| PASS | POST | `/boards/9837752f-aa56-43a1-989d-6c606f643c6f/like` | 201 | Un-likes the board |
| PASS | POST | `/boards/9837752f-aa56-43a1-989d-6c606f643c6f/save` | 201 | Saves the board |
| PASS | POST | `/boards/9837752f-aa56-43a1-989d-6c606f643c6f/save` | 201 | Un-saves the board |
| PASS | POST | `/boards/9837752f-aa56-43a1-989d-6c606f643c6f/copy` | 201 | Copies a public board into my boards (starts private) |
| PASS | PATCH | `/boards/6167bde7-9dd0-4d92-9015-31857bf8b5ab` | 200 | Edits the copied board (owner can modify their copy) |
| PASS | DELETE | `/boards/6167bde7-9dd0-4d92-9015-31857bf8b5ab` | 200 | Deletes the copied board (cleanup) |
| PASS | DELETE | `/boards/9837752f-aa56-43a1-989d-6c606f643c6f` | 200 | Deletes the board |

### Canvas

| Result | Method | Path | Status | Checks |
|---|---|---|---|---|
| PASS | PATCH | `/boards/9837752f-aa56-43a1-989d-6c606f643c6f/canvas/nodes` | 200 | Batch writes node geometry |
| PASS | PATCH | `/boards/9837752f-aa56-43a1-989d-6c606f643c6f/canvas/nodes` | 400 | Rejects a batch containing a foreign node |
| PASS | PATCH | `/boards/9837752f-aa56-43a1-989d-6c606f643c6f/sections/d2a5ec19-604d-4e8c-8a10-aafa57862ad0/frame` | 200 | Places the day frame on the canvas |
| PASS | PATCH | `/boards/9837752f-aa56-43a1-989d-6c606f643c6f/sections/d2a5ec19-604d-4e8c-8a10-aafa57862ad0/frame` | 400 | Rejects an empty frame body |

### Reactions

| Result | Method | Path | Status | Checks |
|---|---|---|---|---|
| PASS | POST | `/reactions` | 201 | Toggles an emoji reaction on the item |
| PASS | GET | `/reactions/reactors?targetType=ITEM&targetId=86b2c7e0-7124-49aa-be33-766ad560e4db` | 200 | Lists who reacted, grouped by emoji |
| PASS | GET | `/reactions/reactors?targetType=ITEM&targetId=00000000-0000-4000-8000-000000000000` | 404 | Rejects reactors for a missing target |

### Comments

| Result | Method | Path | Status | Checks |
|---|---|---|---|---|
| PASS | POST | `/boards/9837752f-aa56-43a1-989d-6c606f643c6f/comments` | 201 | Adds a comment |
| PASS | GET | `/boards/9837752f-aa56-43a1-989d-6c606f643c6f/comments` | 200 | Lists comments on a board |
| PASS | POST | `/boards/9837752f-aa56-43a1-989d-6c606f643c6f/comments` | 400 | Rejects an empty comment |
| PASS | DELETE | `/boards/9837752f-aa56-43a1-989d-6c606f643c6f/comments/4d344a92-ff3a-4f6c-8f4b-ac7d17590b8d` | 200 | Deletes the comment |

### Chat

| Result | Method | Path | Status | Checks |
|---|---|---|---|---|
| PASS | GET | `/chat/boards/9837752f-aa56-43a1-989d-6c606f643c6f` | 200 | Opens (or creates) the board chat room |
| PASS | GET | `/chat/conversations/18bfb8a2-92de-42d0-b3cf-0ac76c989adf` | 200 | Reads the conversation detail |
| PASS | GET | `/chat/conversations/18bfb8a2-92de-42d0-b3cf-0ac76c989adf/messages` | 200 | Lists messages (first cursor page) |
| PASS | POST | `/chat/conversations/18bfb8a2-92de-42d0-b3cf-0ac76c989adf/messages` | 201 | Sends a message |
| PASS | POST | `/chat/conversations/18bfb8a2-92de-42d0-b3cf-0ac76c989adf/read` | 201 | Marks the room read |
| PASS | GET | `/chat/presence` | 200 | Reads the presence map |
| PASS | GET | `/chat/conversations` | 200 | Lists conversations |
| PASS | POST | `/chat/conversations` | 201 | Creates a direct conversation |

### Discovery

| Result | Method | Path | Status | Checks |
|---|---|---|---|---|
| PASS | GET | `/explore` | 200 | Public explore feed (newest) |
| PASS | GET | `/explore?sort=trending` | 200 | Explore feed sorted by trending |
| PASS | GET | `/explore?q=Japan` | 200 | Searches the explore feed |
| PASS | GET | `/explore/following` | 200 | Following feed |

### Follows

| Result | Method | Path | Status | Checks |
|---|---|---|---|---|
| PASS | POST | `/users/83eb4770-a100-4ba1-a843-22e9289ea5ff/follow` | 201 | Follows a user |
| PASS | GET | `/users/83eb4770-a100-4ba1-a843-22e9289ea5ff/followers` | 200 | Lists the followers of a user |
| PASS | GET | `/users/83eb4770-a100-4ba1-a843-22e9289ea5ff/following` | 200 | Lists who a user follows |
| PASS | DELETE | `/users/83eb4770-a100-4ba1-a843-22e9289ea5ff/follow` | 200 | Unfollows the user |
| PASS | POST | `/boards/9837752f-aa56-43a1-989d-6c606f643c6f/follow` | 201 | Follows a board |
| PASS | GET | `/boards/9837752f-aa56-43a1-989d-6c606f643c6f/followers` | 200 | Lists the followers of a board |
| PASS | DELETE | `/boards/9837752f-aa56-43a1-989d-6c606f643c6f/follow` | 200 | Unfollows the board |

### Notifications

| Result | Method | Path | Status | Checks |
|---|---|---|---|---|
| PASS | GET | `/notifications` | 200 | Lists notifications |
| PASS | GET | `/notifications/unread-count` | 200 | Reads the unread count |
| PASS | PATCH | `/notifications/read-all` | 200 | Marks all notifications read |

### Push

| Result | Method | Path | Status | Checks |
|---|---|---|---|---|
| PASS | POST | `/push/tokens` | 201 | Registers a push token |

### Uploads

| Result | Method | Path | Status | Checks |
|---|---|---|---|---|
| PASS | POST | `/uploads/image` | 201 | Multipart image upload returns { url } |
| PASS | GET | `/uploads/47ac54c2-c016-4847-a9a0-57a631810b23.png` | 200 | Uploaded file is served from /uploads |
| PASS | POST | `/uploads/image` | 400 | Rejects a non-image mime type |

### Places

| Result | Method | Path | Status | Checks |
|---|---|---|---|---|
| PASS | GET | `/places/search?q=ramen%20in%20tokyo` | 502 | Proxies Google Places search (needs a valid server API key) |

## Notes

- `GET /places/search` requires a valid `GOOGLE_PLACES_API_KEY` in `backend/.env`. A missing key answers 500 and a placeholder key gets `400 API key not valid` from Google, which the proxy maps to 502; both are expected until a real key is configured.
- `POST /uploads/image` is exercised with a real multipart body (1x1 PNG); a non-image mime type is rejected with 400 and the stored file is fetched back from `/uploads/<filename>`.
- Socket.IO events (`conversation:join`, `message:new`, `message:read`, `user:typing`) are exercised by the web and mobile clients, not by this REST suite.
- Google OAuth (`GET /auth/google`, `GET /auth/google/callback`, `POST /auth/google/mobile`) needs a Google Cloud client; it is not covered here.

