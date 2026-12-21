# UI Icons

The Stitch export ships a hand-picked icon set. It is now vendored into both clients so
the same artwork travels with the code:

```
stitch_travel_board_ui/ui/icons/*.svg   ← original export (reference)
mobile/assets/icons/                    ← mobile copy
web/public/icons/                       ← web/admin copy, served at /icons/<name>.svg
```

Web can render them directly:

```tsx
<img src="/icons/heart fill.svg" alt="" width={18} height={18} />
```

Mobile renders the supplied SVG artwork through `mobile/src/components/ui/brand-icons.tsx` and Expo Image. Web and admin render the same assets through `web/components/ui/brand-icons.tsx`. The adapters cover the dock, Search, location, filters, save, like, share, chat, and notifications. The existing icon libraries supply actions for which the kit has no equivalent.

The Expo copies declare a root color for artwork drawn with `currentColor` so the Android SVG renderer can apply the requested tint. Use the resolved theme's foreground for regular controls and the image foreground for controls over a dark photo scrim.

| Stitch file | Mobile component | Used for |
|---|---|---|
| `mingcute--home-3-fill.svg` | `Ionicons name="home"` | Home tab (active) |
| `material-symbols-light--explore-outline-rounded.svg` | `Ionicons name="compass-outline"` | Explore link |
| `akar-icons--plus.svg` | `Ionicons name="add"` | Create action |
| `mingcute--message-1-fill.svg` | `Ionicons name="chatbox"` | Chat tab (active) |
| `mingcute--message-1-line.svg` | `Ionicons name="chatbox-outline"` | Chat tab |
| `mingcute--notification-fill.svg` | `Ionicons name="notifications"` | Notifications |
| `mingcute--notification-line.svg` | `Ionicons name="notifications-outline"` | Notifications (inactive) |
| `andrsrxn--bookmark.svg` / `-filled` | `Ionicons name="bookmark-outline"` / `"bookmark"` | Save |
| `heart line.svg` / `heart fill.svg` | `Ionicons name="heart-outline"` / `"heart"` | Like |
| `akar-icons--comment.svg` | `Ionicons name="chatbubble-outline"` | Comment |
| `codicon--share.svg` | `Ionicons name="share-outline"` | Share |
| `boxicons--location-filled.svg` | `Ionicons name="location"` | Place pin |
| `solar--tuning-2-linear.svg` | `Ionicons name="options-outline"` | Filters |
| `tabler--search-filled.svg` / `search_24dp…svg` | `Ionicons name="search"` | Search field |
| `board icon.svg` / `board fill.svg` | `Ionicons name="grid-outline"` | Board / saved boards |
| `gridicons--create.svg` | `Ionicons name="create-outline"` | Edit |
| `akar-icons--arrow-up-right.svg` | `Ionicons name="arrow-up-outline"` | Open / jump |
| `home_24dp…svg` | `Ionicons name="home-outline"` | Home (inactive) |
| `icon-park-outline--like.svg` / `-solid` | `Ionicons name="thumbs-up-outline"` / `"thumbs-up"` | Like (alternate) |
| Existing Ionicons fallback | `Ionicons name="locate"` | Locate on the Scoutboard map |
| Existing Ionicons fallback | `Ionicons name="map-outline"` / `"list-outline"` | Scoutboard List/Map toggle |
| Existing Ionicons fallback | `Ionicons name="car-outline"` | Drive route action |
| Existing Ionicons fallback | `Ionicons name="navigate-outline"` | Straight-line leg and map link |
| Existing Ionicons fallback | `Ionicons name="location-sharp"` | Orange place pin and nearby category |
| Existing Ionicons fallback | `Ionicons name="add-circle-outline"` | Add to Board and add search result |

Reviewed 2026-12-21 for the Scoutboard map/list and place detail controls.

Rules:

1. Never draw a bespoke glyph inline when one of these exists.
   The Scoutboard map and place detail use the existing Ionicons fallback list above for controls that have no Stitch export.
2. Icon-only controls need an `accessibilityLabel`; decorative icons get `alt=""` /
   `accessible={false}`.
3. Size stays on the 4 pt grid (16 / 18 / 20 / 24) and inherits the theme colour
   (`theme.text`, `theme.textSecondary`, `theme.primary`).
4. Adding a new Stitch icon: drop the SVG in both folders, add a row above.
