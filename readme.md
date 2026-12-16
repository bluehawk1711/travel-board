# Outscout

Discover travel boards, build a trip itinerary or canvas, and plan together. The web application is the first MVP release target, followed by native Expo parity and the Capacitor Android demo.

## Local development

- Install dependencies in the repository root and each app directory using its checked-in lockfile.
- Create `backend/.env` from `backend/.env.example` using development credentials. Apply `pnpm --dir backend db:migrate` to the intended development database.
- Set `NEXT_PUBLIC_API_URL=http://localhost:4000` in `web/.env.local`. Set the corresponding API address in the Expo client for device testing.
- Start API (:4000), Places (:4001), web (:3000) and Expo/Metro (:8081) with `start-dev.bat`. It reuses running listeners. If Expo's `EXPO_PUBLIC_API_URL` is an ngrok URL, the launcher starts and checks that API tunnel. Use `-NoTunnel` for local-only work, `-Tunnel` to request an ngrok tunnel explicitly, or `-Check` to inspect the plan. Other options include `-NoMobile`, `-NoPlaces` and `-Install`.
- Prefer the terminal? `pnpm dev` runs API, web and mobile together; `pnpm dev:skip-mobile` leaves out Expo.
- Run `pnpm --dir backend lint`, `pnpm --dir backend build`, `pnpm --dir backend test` and `pnpm --dir web build`.

`backend/` is the main authenticated API. `web/` and `mobile/` consume its REST and Socket.IO endpoints. `capacitor/` packages the deployed web app as an Android demo (`app.outcasts.demo`) — see [its README](capacitor/README.md). `places-api/` is the independent Places catalog, `packages/board-schema/` defines board geometry and operations, `shared/` holds cross-client values and `stitch_travel_board_ui/` preserves design references.

Trips open in the Board workspace with a freeform canvas, chronological visiting order, an editable itinerary, shared budget and map. The web and Expo clients use the same persisted trip records and can produce a read-only itinerary. [Travel workspace plan](docs/MASTER_PLAN.md#travel-workspace-delivery)

## Release documentation

| Document | Coverage |
|---|---|
| [Master plan](docs/MASTER_PLAN.md) | Scope, audit, task register and 14-day target |
| [Feature matrix](docs/FEATURE_MATRIX.md) | Current behavior, evidence and gaps |
| [Architecture](docs/ARCHITECTURE.md) | Application, catalog and client boundaries |
| [Source reuse](docs/SOURCE_REUSE_MAP.md) | Reference commits, license decisions and candidate files |
| [Design system](docs/DESIGN_SYSTEM.md) | Brand, existing components and responsive direction |
| [API contract](docs/API_CONTRACT.md) | Current endpoints and integration plans |
| [Places data pipeline](docs/PLACES_DATA_PIPELINE.md) | Catalog, geographic scope and image provenance |
| [Deployment](docs/DEPLOYMENT.md) | Service setup, rollout and recovery |
| [Render deployment guide](docs/RENDER_DEPLOYMENT.md) | Step-by-step Render, web, Expo, Capacitor, Cloudinary/R2, provider and environment setup |
| [Testing and acceptance](docs/TESTING_AND_ACCEPTANCE.md) | Integration, device and performance gates |
| [Release checklist](docs/RELEASE_CHECKLIST.md) | Web and Android sign-off |
| [Progress](docs/PROGRESS.md) | Latest evidence and next task |
| [Third-party notices](docs/THIRD_PARTY_NOTICES.md) | Code, imagery and dependency attribution |

See [repository instructions](AGENTS.md) before contributing.
