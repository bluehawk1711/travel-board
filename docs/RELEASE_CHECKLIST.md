# Release checklist

> **Current state (2026-12-21):** TomTom and OpenTripMap were removed. Google Places API (New) is the only remote paid provider in the Places API service; OpenStreetMap remains the legacy Main API fallback. Catalog and paid-provider caching is disabled; the only Places process cache is the bounded free Wikipedia GeoSearch photo fallback. Android maps use Google Maps through `react-native-maps`; web maps use MapLibre.


## Web gate

- [x] Local backend lint, build and tests, isolated catalog tests, and Next production build.
- [x] Local two-session board and chat, catalog search, account deletion, catalog administration and catalog outage checks.
- [x] Local production browser verification of the travel workspace, private and public access, planned-to-actual expenses and PDF export.
- [ ] Main and catalog migration journals verified in staging and backup/recovery recorded.
- [ ] At least 50 real published places with geographic coordinates and accessible attributed images.
- [ ] Main and catalog health, supported place outage behavior and benchmark report.
- [ ] Email/password, Google OAuth, session and logout, profile/avatar, reset and account management verified.
- [ ] Board lifecycle, itinerary, web MapLibre and Android Google Maps, manual pins and snapshots verified by reload.
- [ ] Wikipedia GeoSearch fallback returns an attributed free thumbnail for a catalog place with no stored photo, displays Source/license links, and does not fail when Wikimedia is unavailable.
- [ ] Mobile Scoutboard map/list shows ordered stops, straight-line distance from the previous stop, total distance, teardrop pins, locate, Drive, editor add-place search/day picker, pin details and open day/place links.
- [ ] Mobile catalog place detail tabs, photo gallery, nearby filters, photo credits and the “Share your experience” heading are verified on an owner device.
- [ ] Travel workspace staging smoke covers saved geometry, independent visiting order, date shortening, generated and edited schedules, revocable PDF presentation, expense CRUD, splits and viewer denial.
- [ ] Authorized OSRM profiles verified for measured routes. Schematic map fallback verified separately.
- [ ] Discovery, search, likes, saving, save-to-day, public sharing and private data authorization verified.
- [ ] Invitations, roles, two browsers, realtime edits and reconnect verified.
- [ ] Migration 0022, automatic trip rooms, recipient-confirmed invitations, Admin completion, private duplication and group polls verified in staging.
- [ ] Direct, group and board messaging with persistent storage, receipts and membership checks.
- [ ] Essential admin CRUD, cache invalidation, moderation, media and audit logging verified.
- [ ] Browser, accessibility, responsiveness, deployment and privacy/terms review complete.
- [ ] API lint/build/test, web production build and live staged smoke complete.
- [ ] External source and image notices checked against release artifacts, including runtime Wikipedia fallback attribution.

## Distribution

- [ ] Web acceptance recorded before starting demo distribution.
- [x] Capacitor debug/demo APK exists with a distinct package identity (`app.outcasts.demo`): built at `capacitor/android/app/build/outputs/apk/debug/app-debug.apk`.
- [ ] Project owner verifies the Capacitor APK on a device (sign-in, board edit, place search, message, Android Back).
- [ ] Expo release APK built and verified on Android. The owner moved Expo ahead of the Capacitor demo after the local web milestone.
- [ ] Project owner verifies native sign-in, board drag/pan/pinch, fullscreen, day moves, schedule generation, budget and splits, native PDF/share, both map states, Safe Area, keyboard behavior and reconnect.
- [ ] Completion report records verified and pending workflows, known defects, migration/import/benchmark totals, build paths, setup and licensing obligations.
