# Maps and place data

Web and Expo render maps through MapLibre and use OpenFreeMap vector tiles. The mobile map uses the Liberty style in light mode and the Dark style in dark mode, with provider attribution available on the map. The board map uses the selected itinerary day and fits its saved stop positions. [OpenFreeMap integration guide](https://openfreemap.org/quick_start/)

Discovery and current in-app place searches query the first-party catalog through the main Nest API. The dedicated Places service owns geographic records, editorial tags, visiting hours and photo attribution. Board items keep a place snapshot so existing plans can open during a catalog outage. The main API owns traveler reviews and queries Open-Meteo-compatible forecasts by place coordinates and destination-local date.

The legacy `/places/search`, `/places/details` and `/places/photo` endpoints still support the older provider-specific data contract. They default to OpenStreetMap. An operator can configure `PLACES_PROVIDER=google` with a server-side `GOOGLE_PLACES_API_KEY` for legacy consumers. The legacy endpoints use rate limits and a provider-specific cache. New discovery searches never use that fallback.

See [deployment](DEPLOYMENT.md) for local data and forecast configuration and [the API contract](API_CONTRACT.md) for the public routes.
