# Maps and place data

Android uses Google Maps through `react-native-maps` (`PROVIDER_GOOGLE`). Set `GOOGLE_MAPS_API_KEY` (or `EXPO_PUBLIC_GOOGLE_MAPS_API_KEY`) before building the native app. The Expo config injects the key into the Android manifest. The APK and production AAB workflows read it from the GitHub secret `GOOGLE_MAPS_API_KEY` (not the old `GOOGLE_MAPS_ANDROID_KEY` name). Without a key, Android shows the list-based map fallback. Web maps continue to use MapLibre with OpenFreeMap tiles unless replaced separately.

The Expo Scoutboard map screen (`mobile/src/app/board/[id]/map.tsx`) has a compact header with back, board title, editor search and map/list toggle, a List/Map segmented control and Drive action. In Map mode it uses orange teardrop pins with white stop numbers, a floating locate action, and a rounded bottom panel headed “N Places in this Scoutboard”. Rows show a thumbnail, order number, category and straight-line distance from the previous stop; the header also shows total straight-line distance between ordered stops. List mode shows the same ordered rows. The existing Drive summary, editor add-place search/day picker, pin detail sheet and open day/place actions remain available. On the Scoutboard overview, each place card also shows its straight-line distance from the previous stop. These leg distances are great-circle measurements, not OSRM road distances; measured drive legs still come from the Drive panel where configured.

The Expo catalog place detail screen (`mobile/src/app/catalog.tsx` → `PlaceDetailScreen`) uses a full-bleed swipeable photo hero with back, share and bookmark controls and a `1/N` counter; an overlapping rounded sheet with title, rating line when reviews exist, address, orange Directions action, Save/Share/Add to Board tiles; and Overview, Reviews, Photos and Nearby tabs. Overview shows opening hours, a Google Maps link, About text, nearby category chips, weather and photo credits. Nearby lists real catalog places with category filters. Missing catalog photos fall back to the free Wikipedia GeoSearch source described below.

Discovery and in-app place searches query the first-party catalog through the main Nest API and merge Google Places API (New) results when the local query is empty. Google Places API (New) is the primary and only remote paid provider in the dedicated Places service. TomTom and OpenTripMap were removed.

OpenStreetMap remains the fallback for the legacy `/places/search`, `/places/details` and `/places/photo` endpoints. `PLACES_PROVIDER` defaults to `google`; if `GOOGLE_PLACES_API_KEY` is missing or `PLACES_PROVIDER=osm`, those legacy endpoints use OpenStreetMap. New discovery searches do not use this legacy path.

## Wikipedia GeoSearch photo fallback

The Places API (`places-api/src/wikipedia.ts`) fills missing catalog photos with a free English Wikipedia GeoSearch lookup. It is server-side only; clients still call the Main API. No API key or billing account is required, but set `WIKIMEDIA_USER_AGENT` (or `WIKIPEDIA_USER_AGENT`) to identify the project and contact. The service must be able to reach `https://en.wikipedia.org` and `https://*.wikimedia.org` over HTTPS.

Request shape:

```text
GET https://en.wikipedia.org/w/api.php
  ?action=query
  &generator=geosearch
  &ggscoord=<latitude>|<longitude>
  &ggsradius=10000
  &ggslimit=20
  &prop=coordinates|pageimages
  &piprop=thumbnail|name
  &pithumbsize=800
  &pilimit=20
  &pilicense=free
  &format=json
  &formatversion=2
```

The lookup runs only when a published place has no stored `primaryImageUrl` (detail) or no rows in `place_images` (photos). It accepts only HTTPS thumbnails on `upload.wikimedia.org`, `*.wikimedia.org` or `*.wikipedia.org`, scores page titles against the place name (normalised tokens and spelling similarity), prefers the closest qualifying article, and returns no image when no title is similar enough. `detail` exposes the chosen thumbnail as `primaryImageUrl`; `photos` returns one synthetic photo with `id: wikipedia:<pageid>`, `attribution: Wikipedia · <article>`, the article URL as `sourceUrl`, a free-license notice and `primary: true`. The app shows the Wikipedia attribution and source/license links.

Hits are cached for 24 hours, misses for 10 minutes, in a bounded 500-entry process cache with in-flight deduplication. A timeout, HTTP error or malformed response returns no fallback photo and never fails the catalog request.

## Caching

Places API catalog reads and paid provider requests are not cached. `CatalogCache` is a pass-through, legacy PlacesService does not cache search/details/photos, and provider responses are `no-store`. The bounded Wikipedia fallback cache above is the only Places API process cache. The legacy places facade does not cache search, details or photo responses.

See [deployment](DEPLOYMENT.md) for local data and forecast configuration and [the API contract](API_CONTRACT.md) for the public routes.
