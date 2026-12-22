# Design system

Use **Outscout** for user-facing product copy. The Stitch brand kit is the artwork source. The Expo app uses `com.outscout.app` for Android and iOS. Existing shared board links use the `travelboard` scheme.

The supplied mark uses two pebbles around a compass-shaped gap. The client copies are in `mobile/assets/brand/` and `web/public/brand/`. Keep the mark's aspect ratio and clear space. Use the dark wordmark on pale surfaces and the ivory or white variant on dark surfaces. The mobile Search screen follows `stitch_travel_board_ui/ui/explore page.pdf`, with the ReactiCX-generated `scale-carousel` in `mobile/src/shared/components/molecules/scale-carousel`, large image-backed banners, horizontally browsable destination shelves and seasonal pagination glyphs (snow, sun, wave or trail) animated per active collection. Home inspiration cards use full-bleed place photography, a location chip, save-to-board control and a concise place label. See the [icon mappings](UI_ICONS.md).

| Token | Role |
|---|---|
| Charcoal `#111111` | Ink and mark |
| Sage `#7A8F7A` | Presence, confirmed state and nature accents |
| Sand `#EDE6D9` | Muted surfaces |
| Outscout orange `#ED5E39` brand, accent `#F58E72` light / `#F7A48C` dark | One mobile accent token (`theme.accent`) for active selections, confirmations, orange actions and highlights so orange stays the same across screens. Prefer charcoal primary buttons with light ink unless an orange confirmation or contextual accent is appropriate. |
| Parchment `#FAF8F3` / `#121110` | Light/dark page background |
| Foreground `#111111` / `#F5F1E8` | Light/dark primary text |
| Danger `#BA1A1A` | Destructive controls with matching semantic foreground |

`shared/index.ts` owns semantic roles. `web/app/globals.css` maps them to Tailwind. `mobile/src/constants/theme.ts` maps them to Expo. Keep the current font configuration where it fits. Use photo-led editorial headings, readable UI sans and tabular numerals for dense metadata. Use 4 px increments, compact 8–12 px control radii, 12–16 px card/panel radii, thin borders and light elevation for raised controls. Start motion at 120 ms for feedback and 180–240 ms for panels, with ease-out on entry. Disable nonessential movement on reduced-motion preference.

Reuse `web/components/ui/` controls and `web/components/shadcn-space/` blocks for buttons, dates, selects, dialog/sheet, feedback, lists, avatars and tooltips. Ports share data and semantics. Use accessible, labeled targets of at least 44 px where space allows and visible focus, hover, pressed, busy, disabled and validation states. Use existing icon mappings, with consistent 16/20/24 px sizes. Keep board and place imagery legible over a scrim and include photo attribution where needed.

Discovery prioritizes photography and masonry. Editing prioritizes day navigation, canvases and persistent actions. Chat uses list, timeline and optional details, with full-height threads on small screens. Administration uses dense tables, filters and responsive detail forms. Review 360, 390, 768, 1024, 1280 and 1440 px widths across light/dark and keyboard-driven states. Supply intentional skeletons and recovery states.

Expo uses Plus Jakarta Sans with white and black page surfaces. Use shared spacing and radius tokens, neutral separators and translucent glass on floating navigation, trip actions and menus. Use accent colors for selection and semantic feedback.

Plan creation uses the six supplied experience photographs. Trip uses forest and sage, Hangout uses honey and peach, Date uses rose and plum, Hiking uses evergreen and stone, Night Out uses midnight and violet, and Custom uses Outscout orange and neutral surfaces. The palettes tint the experience cards, activity choices, icon activity cards, format preview and contextual page washes. Web presents six stages (experience, activities, format, location, details and checklist) with equal editorial cards and cover editing in details. Expo presents five steps. Primary buttons use charcoal; `#ED5E39` is reserved for selected accents, focus context and appropriate confirmation actions.

Own and public mobile profiles share the cover, avatar and action layout. Chat keeps conversation actions and text on neutral surfaces, with a tinted unread row, selected filter and outgoing bubble. Typing `@` in the composer shows eligible members above the input.

The Stitch travel workspace designs guide the immersive cover, compact trip metadata, four tabs, destination cards, timeline, map and financial overview. Plus Jakarta Sans stays consistent across web and Expo. Board is the default tab. Use the muted connector for the same day's stops and an amber dashed connector across days. The web workspace and presentation use the saved appearance preference or system theme. Expo follows the existing shared theme controls. Attribution stays one action away on each licensed cover or destination photo and prints with the itinerary.

## Travel workspace surfaces

| Surface | Treatment |
|---|---|
| Trip detail and overview | Cinematic cover, readable photo overlay, date-derived status, overlapping traveler avatars and compact measures. Planning progress shows the fraction of saved places assigned to a day. The budget opens directly from the overview. |
| Board and fullscreen editor | Neutral dotted field and photo cards with real visit numbers, dates and state labels. The canvas has a fit control, undo, redo, arrangement and save feedback. Fullscreen keeps the trip title, canvas controls and a collapsible destination list. |
| Desktop planning | Day navigation and selected visit details flank the canvas on wide layouts. The visiting list sits below it. At narrow widths the rail content uses the same day groups and visit sheets. |
| Destination sheets and visiting order | Thumbnail, locality, assigned day, time and duration follow a consistent order. Unscheduled places have their own group. Add and edit forms share the same controls and field hierarchy. |
| Itinerary, generation and presentation | Select a day and choose compact or detailed planning. Featured photos and chronological rows identify each day's stops. The generator previews options before applying a new revision. Sharing uses a read-only view with credited photos and print styling. |
| Budget, expense form and expense details | Deep forest for the summary, tabular numerals for amounts and segmented bars for actual and planned spending. Share an accent scale across category and daily charts. Editing, splits and delete actions use the expense sheet. |
| Scoutboard map and place list | A compact header carries back, board title, editor search and map/list toggle; a List/Map segmented control and Drive action sit above the map. Android Google Maps pins use orange teardrop markers with white stop numbers; a floating locate button and rounded bottom panel list places in order with thumbnails, category and straight-line distance from the previous stop, plus total distance. List view shows the same ordered rows full screen. Drive metrics, editor add-place search/day picker, pin details and open day/place actions stay available. |
| Place detail | Full-bleed swipeable photo hero with back, share and bookmark overlay controls and a photo counter; overlapping rounded sheet with title, rating/category/city, address, orange Directions action, Save/Share/Add to Board tiles, Overview/Reviews/Photos/Nearby tabs, weather, photo credits and nearby category chips. |
| Loading and empty workspace | Keep the layout visible with matching cover, timeline and panel shapes. A short empty state points to the applicable next action. |

Use the theme's surface tokens behind search fields and composers. Foreground tokens set icon, text and hint colors. Photo controls pair light glyphs with a dark scrim. Use Select for a single choice, underlined tabs for workspace navigation, and chips for compact choices that can be combined. Use typography variants with enough line height for the font.

### PanelUI in Expo

The PanelUI CLI copies components and their dependencies into `mobile/src/components/panelui/`. Uniwind compiles the registry styles using the existing CSS entry, and the same Settings preference controls both themes. PanelUI haptics use Outscout's preference. DateTimePicker renders within forms and AppSheet surfaces. AppSelect opens an anchored option menu in a transparent native Modal. Its field keeps its height while the menu opens. Long lists scroll, searches stay above the keyboard, and outside taps or Android back dismiss the menu. Selection returns focus to the field. [PanelUI CLI](https://panelui.dev/docs/cli) · [React Native Modal](https://reactnative.dev/docs/modal)

Home offers single cards by default and a two-column grid through the control beside the inspiration filter. Both layouts use the same places, category selection and save actions. Switching layouts lasts for the current screen session. Discovery photographs use a transparent-to-dark fade behind their labels. The banner's active seasonal icon has a fixed center slot between balanced side containers and changes artwork when the collection changes. Motion follows the reduced-motion preference.

| Component | Outscout use |
|---|---|
| DateTimePicker | Optional checklist deadlines. A picker change stays provisional until the user applies it. |
| Select | Board settings, expense fields, location suggestions, itinerary and route filters, checklist assignments, invitations and roles, note links, journal day and mood, and chat and board collection filters. |
| WeekStrip | Itinerary day navigation for dated plans. Undated plans use a day selector. |
| Sortable | Drag handles and accessibility actions for reordering visits within a day. The existing board API persists the order. |
| PageHeader | Shared masthead for own and public profiles with a banner, avatar, identity, and actions. |
| Countdown | Overview of a plan that has yet to start. Plan clock times are interpreted in the device's local time zone for the countdown. |
| Flow | Example graph on the Standard format step. |
| Camera | Optional cover capture with camera permission, then the existing crop and upload step. |
| EmptyState and Skeleton | Empty lists and retry states use EmptyState. Data loads use layout-shaped shimmer placeholders with one animation clock per section. Reduced-motion mode shows still shapes. |

The board overview shows the full cover and its credit. The editor places the canvas below compact board details and a tab rail. The details form offers cover management without the full cover.

All mobile bottom sheets use `AppSheet` in `mobile/src/components/ui/app-sheet.tsx`. It supplies the native drag handle, title and close control, shared theme colors and keyboard-aware scrolling. Short actions use the half and full snap points. Long forms and the image editor use the expanded mode.
