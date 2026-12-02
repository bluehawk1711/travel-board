/**
 * Places domain types shared by every provider.
 *
 * A provider (Google Places or OpenStreetMap/Nominatim) returns these shapes;
 * `PlacesService` owns caching, rate limits, and the HTTP surface. Keeping the
 * types here means switching providers never changes the API contract the
 * mobile and web clients consume.
 */

/** A fetched Places photo: raw bytes + the upstream content type. */
export interface PlacePhoto {
  buffer: Buffer;
  contentType: string;
}

export interface PlaceResult {
  placeId: string;
  name: string;
  formattedAddress: string | null;
  location: { lat: number; lng: number } | null;
  types: string[];
  rating: number | null;
  userRatingCount: number | null;
  /** Provider photo reference; null when the provider has no photos (OSM). */
  photoName: string | null;
}

/** A single review snippet surfaced on the place card. */
export interface PlaceDetailsReview {
  author: string | null;
  rating: number | null;
  text: string;
  publishedAt: string | null;
}

/** Aggregated place card — everything the place sheet renders. */
export interface PlaceDetails {
  placeId: string;
  name: string;
  formattedAddress: string | null;
  location: { lat: number; lng: number } | null;
  types: string[];
  /** Human category label, e.g. "Cafe". */
  categoryLabel: string | null;
  rating: number | null;
  userRatingCount: number | null;
  /** Provider enum, e.g. Google's `PRICE_LEVEL_MODERATE`. */
  priceLevel: string | null;
  summary: string | null;
  websiteUri: string | null;
  mapsUri: string | null;
  /** Weekday descriptions, up to 7 entries. */
  openingHours: string[];
  /** Photo resource names — clients proxy them through `GET /places/photo`. */
  photos: string[];
  /** Up to 3 snippets, text truncated to 400 chars each. */
  reviews: PlaceDetailsReview[];
}

export interface SearchOptions {
  lat?: number;
  lng?: number;
  radius?: number;
}

export type PlacesProviderName = 'google' | 'osm';
