# Source reuse map

> **Current state (2026-12-21):** TomTom and OpenTripMap were removed. Google Places API (New) is the only remote paid provider in the Places API service; OpenStreetMap remains the legacy Main API fallback. Catalog and paid-provider caching is disabled; the only Places process cache is the bounded free Wikipedia GeoSearch photo fallback. Android maps use Google Maps through `react-native-maps`; web maps use MapLibre.


## Native motion and discovery

| Feature | Verified source at `ca19ee82ee4ae29da5892f97452ec0b60549d65a` | Destination | Adaptation |
|---|---|---|---|
| Banner motion | ReactiCX `src/components/molecules/scale-carousel` | `mobile/src/shared/components/molecules/scale-carousel` | MIT; added with `pnpm dlx reacticx add scale-carousel`, then adapted for reduced motion, snapped index callbacks and haptics. Used by Search with seasonal animated pagination. |
| Search focus | ReactiCX `src/components/base/scrollable-search` | `mobile/src/components/reacticx/scrollable-search` | MIT. Use the inline search variant in Search and the Explore map. React Native Reanimated, Worklets and Expo Blur. |
| Toasts and board QR | ReactiCX `src/components/molecules/Toast`, `src/components/base/qr-code` | `mobile/src/components/reacticx/Toast`, `mobile/src/components/reacticx/qr-code` | MIT. Use the global feedback store and share the registered `travelboard` scheme. QR uses `react-native-qrcode-styled` and `react-native-svg`. |
| Parallax | ReactiCX `src/components/templates/parallax-header` | `mobile/src/components/reacticx/parallax-header` | MIT. Use the animated image header on place detail. |

Reviewed `03-full-bottom-sheet/components/BottomSheet.tsx` in `enzomanuelmangano/what-about-gestures` at `eb3a9995e2cfa7c26a985f34eca162ed843650a0`. The checked source had no reuse license. The inspiration filter uses the Expo UI sheet already present in Outscout. Device QA and distributions are tracked in [PROGRESS.md](PROGRESS.md).

References are shallow clones under ignored `tmp/references/`. Commit pins below refer to locally inspected Git trees. Outcasts retains its current licensing posture by owner decision. TREK is the primary behavioral reference and stays outside the distributed application. Slade Chat and TripBuddy had no reuse license in the audited trees and are behavioral references.

## TREK behavior inventory

Repository [liketrek/TREK](https://github.com/liketrek/TREK), commit `a4446f16bed419279182f02a2684d737cdb01b2e`, actual root [AGPL-3.0 license](https://github.com/liketrek/TREK/blob/a4446f16bed419279182f02a2684d737cdb01b2e/LICENSE). Paths are repository-relative. Each destination uses existing Outcasts functionality or an independent implementation. No TREK dependencies are required and runtime comparison is pending.

| Feature | Exact source paths | Outcasts destination and remaining adaptation |
|---|---|---|
| Trip creation, management, dates and dashboard | `client/src/components/Trips/TripFormModal.tsx`, `client/src/components/Trips/TripDateReview.tsx`, `client/src/pages/DashboardPage.tsx`, `client/src/pages/dashboard/useDashboard.ts` | Existing board create/detail routes and form. Add metadata, taxonomy and dates verification. |
| Day itinerary, cross-day drag | `client/src/components/Planner/DayPlanSidebar.tsx`, `client/src/components/Planner/DayPlanSidebar.multiDayMove.ts`, `client/src/pages/tripPlanner/useDayPlanEdits.ts` | Web editor over existing transactional section/item writes. |
| Place cards, search, nearby and saved places | `client/src/components/Planner/PlaceDetailsColumn.tsx`, `client/src/components/Planner/usePlaceSearch.ts`, `client/src/components/Map/usePoiExplore.ts`, `client/src/pages/tripPlanner/useMapPlaces.ts` | Places API, web place picker and copy-to-day workflow. Use the Outcasts catalog and authorized tiles. |
| Map, markers, clustering, selection and sync | `client/src/components/Map/MapViewGL.tsx`, `client/src/components/Map/placeClusterLayers.ts`, `client/src/components/Map/useSelectionCameraGL.ts`, `client/src/pages/tripPlanner/PlanMapStage.tsx` | Shared web MapLibre surface. Use first-party typed snapshots, selection and bounds behaviors. |
| Collaboration, realtime, sharing and permissions | `client/src/hooks/useTripWebSocket.ts`, `client/src/api/websocket.ts`, `client/src/components/Trips/TripShareDialog.tsx`, `client/src/pages/JoinTripPage.tsx`, `client/e2e/help/trip-collab.guide.ts` | Existing Nest Socket.IO role model and web client. Add invitation and rejoin acceptance. |
| Chat, groups, live activity and chat media | `client/src/components/Collab/CollabChat.tsx`, `client/src/components/Collab/useCollabChatData.ts`, `client/src/components/Collab/useChatImages.ts`, `server/src/nest/collab/collab.service.ts` | Existing Outcasts direct, group and board rooms. Presence protocol stays with existing gateway and Redis. |
| Bookings, reservations, checklists and expenses | `client/src/components/Planner/bookings/BookingsList.tsx`, `client/src/components/Planner/bookings/useReservationCard.ts`, `client/src/components/Packing/PackingListPanel.tsx`, `client/src/components/Budget/CostsPanel.tsx` | Preserve existing typed blocks and budget calculations. Advanced modules are outside the release scope. |
| Files and images | `client/src/pages/FilesPage.tsx`, `client/src/utils/uploadQueue.ts`, `server/src/nest/common/place-image-upload.ts`, `server/src/nest/storage/storage-upload.factory.ts` | Existing upload API and planned R2 storage boundary. |
| Responsive navigation and offline | `client/src/components/Layout/BottomNav.tsx`, `client/src/components/Layout/Navbar.tsx`, `client/src/mobile/screens/dashboard/MDashboard.tsx`, `client/src/db/offlineDb.ts` | Responsive web shell and existing Expo read cache. Full offline writes are deferred. |
| Capacitor and admin | `client/capacitor.config.ts`, `client/src/pages/NativeHandoffPage.tsx`, `client/src/pages/AdminPage.tsx`, `client/src/components/Admin/AuditLogPanel.tsx` | Separate Android demo with system-browser auth after web acceptance. Extend existing admin guard and audit paths. |

## Secondary candidates

An MIT root license permits commercial reuse subject to its notices. Candidates require file, asset and dependency review before integration. The next section records integrated source and evidence.

| Feature and source | Commit and license | Exact candidate paths | Destination, dependencies and selection |
|---|---|---|---|
| [OpenTripPlanner](https://github.com/clawnify/OpenTripPlanner) catalog, map and itinerary | `8b4403d507f7f0fac47d6f22b7c71e9ed3d19309`, MIT | `src/server/db.ts`, `src/client/components/places/places-page.tsx`, `src/client/components/map/map-page.tsx`, `src/client/components/map/marker.ts`, `src/client/components/trips/trip-page.tsx` | Consider markup and common UI behavior for catalog and picker. Replace upstream transport, geography model and mapping adapter. |
| [TravelPlanner](https://github.com/geopap/travelplanner) Next itinerary and invitations | `af2d6a4f344b4d503444de71922e252bac5690fe`, MIT | `app/src/components/itinerary/ItineraryView.tsx`, `app/src/components/itinerary/ItineraryItemForm.tsx`, `app/src/components/itinerary/AddToItineraryDialog.tsx`, `app/src/app/invite/[token]/page.tsx`, `app/src/app/api/trips/[id]/accommodations/route.ts`, `app/src/app/api/trips/[id]/transportation/route.ts` | Evaluate component extraction for web editor and copy-to-day. Keep current JWT, API and role checks. |
| [TripBuddy](https://github.com/Retenozz/TripbuddyApp) native | `cd7c9de05dbd441a6de952480b0a4056a87962b2`, reuse license not verified | `src/screens/tabs/ItineraryTab.js` | Behavior only during Expo port. No Supabase dependency to add. |

The Expo itinerary follows the owner's sketch. TREK's `client/src/mobile/components/MDayPager.tsx` and `client/src/mobile/screens/trip/plan/MPlanTimeline.tsx` and TripBuddy's `src/screens/tabs/ItineraryTab.js` informed selected-day navigation and edit entry points. The native implementation in `mobile/src/components/board/itinerary-workspace.tsx` uses existing Outcasts controls and board mutations. No reference code or repository assets were copied into the Expo app. Android acceptance is tracked in [PROGRESS.md](PROGRESS.md).
| [Quickdraw](https://github.com/quickdrawjs/quickdraw) canvas | `30c9924ec1ac0e87ed6b1a1cb950685f8cad2a1e`, MIT | `packages/core/src/store.js`, `packages/react/src/index.js`, `packages/react-native/src/bridge.js` | Evaluated first. Its independent drawing store and RN WebView bridge would add conversion and touch QA to the existing card/geometry system. Extend Outcasts canvas first. |
| [React Flow](https://github.com/xyflow/xyflow) canvas | Reviewed `9635a064f9d44cc10c460e3a0c9ca20ad0852450`, MIT | `packages/react/src/hooks/useDrag.ts`, `examples/react/src/examples/SaveRestore/index.tsx` | Selected `@xyflow/react` 13.0.3 for the web canvas. The npm release and integrity are locked. |
| [Excalidraw](https://github.com/excalidraw/excalidraw) canvas | `9eb7bb7aa89429b2463ac767bae505553d48603d`, MIT root | `packages/excalidraw/components/canvases/InteractiveCanvas.tsx`, `packages/excalidraw/data/restore.ts` | Separate scene persistence and rendering are disproportionate for the release. No dependency planned. |
| [Slade Chat](https://github.com/PrimeSlade/slade-chat) chat architecture | `ae13bb843db0f0c4e958507bcc465f6b4bf03447`, reuse license not verified | `apps/api/src/chat/chat.gateway.ts`, `apps/web/components/chat-window/chat-input.tsx`, `apps/web/components/message/message-list.tsx` | Behavioral reference for optimistic messaging and playback. Keep existing JWT, Drizzle and Socket.IO. |
| [ChatCN](https://github.com/leonickson1/chatcn) chat primitives | `a7be5c3aedebed3441594ce8f532acc168c1628c`, MIT | `src/components/ui/chat/chat.tsx`, `src/components/ui/chat/layouts.tsx`, `src/components/ui/chat/hooks.ts` | Primary frontend candidate. Evaluate targeted extraction into existing chat components after auditing React, CSS and dependencies. |
| [Chat UI](https://github.com/Serkanbyx/chat-ui) bubbles and composer | `ca67d34a95b373170063dec75798f86273536c9f`, MIT | `src/components/chat/MessageBubble.tsx`, `src/components/chat/MessageInput.tsx`, `src/components/chat/ConversationItem.tsx` | Primary frontend candidate for presentation. Replace demo store and confirm icon/motion dependency compatibility. |
| [Shadcn Chat](https://github.com/jakobhoeg/shadcn-chat) message list | `47e5f8af020b6eacbd4cbd6ad5f6ff8d60e76aa8`, MIT | `packages/ui/src/components/ui/chat/chat-bubble.tsx`, `packages/ui/src/components/ui/chat/chat-input.tsx`, `packages/ui/src/components/ui/chat/chat-message-list.tsx` | Fallback primitives if the existing Shadcn Space block lacks a needed state. Use existing styles and real Outcasts transport. |
| [React Chat](https://github.com/taniarascia/chat) | `c2ee1db738bf7909cc70a23e9919654b11152d78`, MIT | `client/src/store/messages.slice.ts`, `client/src/store/users.slice.ts` | Minimal fallback reference for message merge only. No Redux store migration. |

## Integrated source

| Feature | Source and commit | Destination and mode | Dependencies and verification |
|---|---|---|---|
| Spatial canvas | [React Flow](https://reactflow.dev/api-reference/react-flow), npm `@xyflow/react@13.0.3`, MIT | Library dependency in `web/components/travel-workspace/spatial-board.tsx`. Card markup, connectors and ordering are implemented in Outscout. | React, xyflow system. Chrome verified drag persistence and coordinate conflict checks. |
| Native itinerary PDF | [Expo Print](https://docs.expo.dev/versions/v57.0.0/sdk/print/), npm `expo-print@57.0.2`, `9e5319c0f821a27b7924841903abae50e2b41790`, MIT | Library dependency in `mobile/src/lib/trip-pdf.ts`. Its input is the shared itinerary presentation contract. | Expo SDK 57 and existing Expo Sharing. Expo type check and lint pass. The owner verifies actual file export on-device. |
| Save place or item to an itinerary | [TravelPlanner AddToItineraryDialog](https://github.com/geopap/travelplanner/blob/af2d6a4f344b4d503444de71922e252bac5690fe/app/src/components/itinerary/AddToItineraryDialog.tsx), `af2d6a4f344b4d503444de71922e252bac5690fe`, MIT | Adapted section selection and submit-state flow into `web/components/save-to-board.tsx`. Reused Radix/shadcn controls and Nest board mutations. | React, existing React Query and component primitives. Local Chrome verified saving a catalog place into a newly created private board and day. Cross-board item copy remains an acceptance check. |
| Wikipedia GeoSearch photo fallback | [MediaWiki API: Geosearch](https://www.mediawiki.org/wiki/API:Geosearch), free public endpoint; no code copied | Server-side client in `places-api/src/wikipedia.ts` uses `en.wikipedia.org/w/api.php` with `pilicense=free`, title matching, HTTPS thumbnail allowlist, `WIKIMEDIA_USER_AGENT` and a bounded process cache. | No new package dependency. Places API build, three Wikipedia unit tests and the catalog fallback test pass; a live read-only GeoSearch smoke returned expected page thumbnails on 2026-12-21. |

Screen and UI collection selection starts with checked-in shadcn and Shadcn Space. Further registries are evaluated against an actual component gap. Existing third-party artifacts require an inventory before release. See [third-party notices](THIRD_PARTY_NOTICES.md).

## Trip planning references

TREK commit `a4446f16bed419279182f02a2684d737cdb01b2e` is AGPL-3.0. Outscout retains its existing licensing posture. The trip workflows use TREK as a behavior reference.

| Feature | Reference files | Outscout implementation |
|---|---|---|
| Day board and place picker | `client/src/mobile/components/MDayPager.tsx`, `client/src/mobile/screens/trip/plan/MPlanTimeline.tsx`, `client/src/components/Planner/placeDialogParts.tsx`, `client/src/mobile/screens/trip/sheets/MPlaceEditSheet.tsx` | Native `itinerary-workspace.tsx` and `sortable-stop-grid.tsx`, plus existing web and native item editors. The apps use the shared board contract and existing item mutations. |
| Driving and route search | `client/src/pages/tripPlanner/PlanMapStage.tsx`, `client/src/components/Roadtrip/RoadtripSidebar.tsx`, `client/src/mobile/screens/trip/roadtrip/MRoadtripTab.tsx` | `backend/src/boards/board-driving.service.ts`, `board-drive-places.service.ts`, `web/components/trip-drive.tsx` and the native board map. Verified day routing, private access and geometry. |
| Journal | `client/src/pages/JourneyPage.tsx` | `web/components/trip-journal.tsx`, `mobile/src/app/board/[id]/journal.tsx`, `shared/journal.ts`. Verified browser entry creation and reload. |

Route corridor search uses [Turf point-to-line-distance](https://github.com/Turfjs/turf/tree/v7.3.4/packages/turf-point-to-line-distance) 7.3.4 under the MIT license. It is a backend dependency used by `board-drive-places.service.ts`. The driving spec exercises places near and far from a route.
