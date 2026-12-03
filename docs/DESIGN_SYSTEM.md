# Design system

Use **Outcasts** for user-facing product copy. The shared display configuration uses this name. Package identifiers, OAuth redirect schemes and established domains retain their current values.

The supplied mark uses two pebbles around a compass-shaped gap. Its variants and the app icon are under `mobile/assets/images/` and `stitch_travel_board_ui/ui/`. Preserve the mark, keep a pebble of clear space and use the filled version at favicon size. Reference themes include `stitch_travel_board_ui/terra_nova_travel/DESIGN.md` and the itinerary, discovery and chat screenshots beside it. See the preserved [brand reference](BRAND_IDENTITY.md) and [icon mappings](UI_ICONS.md).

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
