# Outscout — Brand Identity

Reviewed 2026-12-21; no mark, palette or typography changes.

**Source:** the supplied identity sheet (logo, idea, palette, mark variations, app icon)
and the existing app logo assets in `mobile/assets/images/`.

---

## 1. The mark

Two soft pebble shapes, each rotated, touching at the centre: **two paths → one
journey**. The negative space between them reads as a compass point / the "spark" of a
plan coming together.

| Variation | Use |
|---|---|
| **Primary** (two separate pebbles) | Splash, marketing, empty states, about screens |
| **Filled** (pebbles merged) | App icon, favicons, very small sizes |
| **Outline** (single continuous stroke) | Watermarks, over photography, loading states |

Clear space: at least the height of one pebble on every side. Never rotate the mark,
never add a gradient, never place it on a busy photo without the scrim.

Wordmark: lowercase **outscout**, geometric sans, generous letter spacing removed
(tight, ~-2%). Tagline lockup: `Discover · Plan · Go Together`.

---

## 2. Palette

Four colours, nothing else invented.

| Token | Hex | Meaning | Where it lands |
|---|---|---|---|
| Charcoal | `#111111` | Ink, logo, body copy | `foreground`, `text`, icon colour |
| Sage | `#7A8F7A` | Nature, confirmed, presence | `success`, presence dots, map accents |
| Sand | `#EDE6D9` | Warm paper, cards, sheets | `secondary`, elevated surfaces, app-icon background |
| Terracotta | `#E58B68` | The accent — actions, active tabs, highlights | `primary`, `ring`, FABs, mentions |

Derived tints (all in `shared/index.ts`):

- background `#FAF8F3` (parchment), dark `#121110`
- primaryDark `#C9714F` (hover/pressed), primaryContainer `#F9E4DA`
- success `#5F7A62` (Sage darkened for AA on cream), successContainer `#E4EDE3`
- border `#E4DCCD`, input `#EFE9DD`, mutedForeground `#6B6660`
- info `#4E7268` (deep sage-teal, maps/transit/AI), golden `#B98336` (ratings)

Contrast rules:

- Text on Terracotta is **Charcoal**, not white (`primaryForeground: #1A0F0A`).
- White text is only used over photography and on the filled Charcoal bubble
  (own messages).
- Never use two accent colours on one control; Sage is semantic (success/presence),
  not decorative.

---

## 3. Typography

- UI + display: **Plus Jakarta Sans** (400–800). Already loaded on web
  (`next/font`) and mobile (`Fonts.sans`).
- Mono: Geist Mono for codes, confirmation numbers, timestamps in data views.
- Display sizes: 44/34 (web/mobile), headline 30/24/20, body 16, caption 12.
- Weight: 800 for display, 700 for headings and buttons, 500–600 for body.

---

## 4. App icon & splash

- Icon: filled mark on Sand (`#EDE6D9`), charcoal glyph, 22 % rounding handled by the
  platform. Files: `mobile/assets/images/icon.png`, `logo.png`, `favicon.png`,
  `splash-icon.png`.
- Android adaptive icon background: Sand (`mobile/app.json`).
- Splash: parchment `#FAF8F3` with the mark centred.

---

## 5. Implementation map

| Surface | Source of truth |
|---|---|
| Mobile | `shared/index.ts` → `THEME.colors` → `mobile/src/constants/theme.ts` |
| Web + admin | `shared/index.ts` → CSS variables injected in `web/app/layout.tsx` → `web/app/globals.css` (`@theme inline`) |
| Social preview / metadata | `APP` in `shared/index.ts` |

Changing a brand colour is a **one-line edit in `shared/index.ts`**; both clients pick
it up. Do not hardcode hexes in screens — add a token instead.

---

## 6. Logo assets in the repo

- `mobile/assets/images/Minimal Outscout Logo Mark.png` — primary/filled mark.
- `mobile/assets/images/logo.png` — mark on Sand (adaptive icon foreground).
- `mobile/assets/images/icon.png` — filled app icon.
- `stitch_travel_board_ui/travel_board_app_logo/` — original exports.

---

## 7. Voice

Short, warm, practical. "Two paths, one journey" is the story; copy talks about *the
plan* and *the group*, never about "boards" in marketing surfaces. Empty states invite
an action ("Drop a stop here", "Add your first day"), never scold.
