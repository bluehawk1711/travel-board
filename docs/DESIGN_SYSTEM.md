# Design system

Use **Outscout** for user-facing product copy. The Stitch brand kit is the artwork source. The Expo app uses `com.outscout.app` for Android and iOS. Existing shared board links use the `travelboard` scheme.

The supplied mark uses two pebbles around a compass-shaped gap. The client copies are in `mobile/assets/brand/` and `web/public/brand/`. Keep the mark's aspect ratio and clear space. Use the dark wordmark on pale surfaces and the ivory or white variant on dark surfaces. The mobile Search screen follows `stitch_travel_board_ui/ui/explore page.pdf`, with editorial banners and horizontal photo shelves. See the [icon mappings](UI_ICONS.md).

| Token | Role |
|---|---|
| Charcoal `#111111` | Ink and mark |
| Sage `#7A8F7A` | Presence, confirmed state and nature accents |
| Sand `#EDE6D9` | Muted surfaces |
| Terracotta `#E58B68` | Primary actions with dark ink |
| Parchment `#FAF8F3` / `#121110` | Light/dark page background |
| Foreground `#111111` / `#F5F1E8` | Light/dark primary text |
| Danger `#BA1A1A` | Destructive controls with matching semantic foreground |

`shared/index.ts` owns semantic roles. `web/app/globals.css` maps them to Tailwind. `mobile/src/constants/theme.ts` maps them to Expo. Keep the current font configuration where it fits. Use photo-led editorial headings, readable UI sans and tabular numerals for dense metadata. Use 4 px increments, compact 8–12 px control radii, 12–16 px card/panel radii, thin borders and light elevation for raised controls. Start motion at 120 ms for feedback and 180–240 ms for panels, with ease-out on entry. Disable nonessential movement on reduced-motion preference.

Reuse `web/components/ui/` controls and `web/components/shadcn-space/` blocks for buttons, dates, selects, dialog/sheet, feedback, lists, avatars and tooltips. Ports share data and semantics. Use accessible, labeled targets of at least 44 px where space allows and visible focus, hover, pressed, busy, disabled and validation states. Use existing icon mappings, with consistent 16/20/24 px sizes. Keep board and place imagery legible over a scrim and include photo attribution where needed.

Discovery prioritizes photography and masonry. Editing prioritizes day navigation, canvases and persistent actions. Chat uses list, timeline and optional details, with full-height threads on small screens. Administration uses dense tables, filters and responsive detail forms. Review 360, 390, 768, 1024, 1280 and 1440 px widths across light/dark and keyboard-driven states. Supply intentional skeletons and recovery states.

Expo uses Plus Jakarta Sans with white and black page surfaces. Use shared spacing and radius tokens, neutral separators and translucent glass on floating navigation, trip actions and menus. Use accent colors for selection and semantic feedback. The native trip workspace opens on a two-column day grid. The web itinerary edits the same board data.

Use the theme's surface tokens behind search fields, message chips and composers. Foreground tokens set the icon, text and hint colors. Photo overlay controls pair light glyphs with a dark scrim. Reuse `Chip` for selected and unselected filters, including chat. Use typography variants with a line height that accommodates the font and let banners grow when their text wraps.

All mobile bottom sheets use `AppSheet` in `mobile/src/components/ui/app-sheet.tsx`. It supplies the native drag handle, title and close control, shared theme colors and keyboard-aware scrolling. Short actions use the half and full snap points. Long forms and the image editor use the expanded mode.
