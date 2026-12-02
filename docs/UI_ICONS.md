# UI Icons

The Stitch export ships a hand-picked icon set. It is now vendored into both clients so
the same artwork travels with the code:

```
stitch_travel_board_ui/ui/icons/*.svg   ← original export (reference)
mobile/assets/icons/*.svg               ← mobile copy (24 files)
web/public/icons/*.svg                  ← web/admin copy, served at /icons/<name>.svg
```

Web can render them directly:

```tsx
<img src="/icons/heart fill.svg" alt="" width={18} height={18} />
```

Mobile renders icons through `@expo/vector-icons` (no `react-native-svg` dependency, no
native rebuild). Each Stitch icon maps to the closest icon in the loaded font, so the
visual language matches without shipping a second icon runtime:

| Stitch file | Mobile component | Used for |
|---|---|---|
| `mingcute--home-3-fill.svg` | `MaterialCommunityIcons name="home"` | Home tab (active) |
| `material-symbols-light--explore-outline-rounded.svg` | `MaterialCommunityIcons name="magnify"` | Explore tab |
| `akar-icons--plus.svg` | `MaterialCommunityIcons name="plus"` | Create FAB |
| `mingcute--message-1-fill.svg` | `MaterialCommunityIcons name="chat"` | Chat tab (active) |
| `mingcute--message-1-line.svg` | `MaterialCommunityIcons name="chat-outline"` | Chat tab |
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
| `home_24dp…svg` | `MaterialCommunityIcons name="home-outline"` | Home (inactive) |
| `icon-park-outline--like.svg` / `-solid` | `Ionicons name="thumbs-up-outline"` / `"thumbs-up"` | Like (alternate) |

Rules:

1. Never draw a bespoke glyph inline when one of these exists.
2. Icon-only controls need an `accessibilityLabel`; decorative icons get `alt=""` /
   `accessible={false}`.
3. Size stays on the 4 pt grid (16 / 18 / 20 / 24) and inherits the theme colour
   (`theme.text`, `theme.textSecondary`, `theme.primary`).
4. Adding a new Stitch icon: drop the SVG in both folders, add a row above.
