import type {
  PlaceDetails,
  PlacePhoto,
  PlaceResult,
  PlacesProviderName,
  SearchOptions,
} from '../places.types';

/**
 * What the rest of the app needs from a places backend.
 *
 * Two implementations ship: Google Places (rich data, billed) and
 * OpenStreetMap/Nominatim (open data, no photos or ratings). The active one is
 * chosen with `PLACES_PROVIDER` (`google` | `osm`), so swapping does not touch
 * controllers, DTOs, caching, or clients.
 */
export interface PlacesProvider {
  readonly name: PlacesProviderName;

  search(query: string, options?: SearchOptions): Promise<PlaceResult[]>;

  details(placeId: string): Promise<PlaceDetails>;

  photo(photoName: string, maxWidthPx: number): Promise<PlacePhoto>;
}
