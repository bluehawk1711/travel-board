export interface GeographicPoint {
  latitude: number;
  longitude: number;
}

export interface ProviderPlaceReference {
  provider: string;
  providerId: string;
  providerType: string;
}

export interface NormalizedProviderPlace {
  reference: ProviderPlaceReference;
  name: string;
  location: GeographicPoint | null;
  formattedAddress: string | null;
  /** Provider-supplied address components; absent when the provider omits them. */
  locality?: string | null;
  region?: string | null;
  country?: string | null;
  countryCodeIso2?: string | null;
  categories: string[];
  attribution: string[];
  /** Opaque provider photo identifier resolved by the server-side photo proxy. */
  photoName?: string | null;
  /** Every photo the provider returned, in order, for the detail gallery. */
  photoNames?: string[];
  /** Photographer credits required by Google whenever a photo is rendered. */
  photoAttribution?: string | null;
  /**
   * Free Wikipedia thumbnail, set only when the provider returned no photo.
   * Served directly from upload.wikimedia.org — no proxy and no Google bytes.
   */
  imageUrl?: string | null;
  /** `Wikipedia · <article>` credit for `imageUrl`. */
  imageAttribution?: string | null;
  /** Wikipedia article backing `imageUrl`. */
  imageSourceUrl?: string | null;
  /** Human readable primary type, e.g. "Café" instead of `cafe`. */
  primaryTypeDisplayName?: string | null;
  /** Google rating out of 5; present only when the provider returned one. */
  rating?: number | null;
  /** Number of Google ratings behind `rating`. */
  userRatingCount?: number | null;
  /** Google `PRICE_LEVEL_*` enum, e.g. `PRICE_LEVEL_MODERATE`. */
  priceLevel?: string | null;
  websiteUri?: string | null;
  phone?: string | null;
  /** Provider's own directions URL; coordinates are the fallback. */
  googleMapsUri?: string | null;
  /** Google editorial blurb used as the detail screen's About text. */
  editorialSummary?: string | null;
  /** `regularOpeningHours.weekdayDescriptions`, one line per weekday. */
  openingHours?: string | null;
  /** Whether the place is open right now, when the provider says so. */
  openNow?: boolean | null;
  /** Today's line from `currentOpeningHours`, e.g. "9:00 AM – 11:00 PM". */
  todayHours?: string | null;
  /** Google review snippets for the detail screen's Reviews tab. */
  reviews?: ProviderReview[];
}

export interface ProviderReview {
  text: string;
  author?: string;
  rating?: number | null;
  /** RFC3339 publish timestamp. */
  publishedAt?: string;
  /** Human relative time, e.g. "2 months ago". */
  relativeTime?: string;
}

export interface ProviderSearchResult {
  items: NormalizedProviderPlace[];
  attribution: string[];
  provider: string;
  nextPageToken?: string | null;
}

export interface ProviderPhoto {
  buffer: Buffer;
  contentType: string;
}

export interface PlacesSearchOptions {
  latitude?: number;
  longitude?: number;
  radiusMeters?: number;
  countryCodeIso2?: string;
  language?: string;
  maxResults?: number;
  includedTypes?: string[];
  pageToken?: string;
}

export interface PlacesProvider {
  readonly id: string;
  suggest(
    query: string,
    sessionId: string,
    userId: string,
    options?: PlacesSearchOptions,
  ): Promise<ProviderSearchResult>;
  discover(
    query: string,
    sessionId: string,
    userId: string,
    options?: PlacesSearchOptions,
  ): Promise<ProviderSearchResult>;
  nearby?(
    includedTypes: string[],
    sessionId: string,
    userId: string,
    options: PlacesSearchOptions,
  ): Promise<ProviderSearchResult>;
  details(
    type: string,
    id: string,
    sessionId: string,
    userId: string,
  ): Promise<NormalizedProviderPlace>;
  photo?(photoName: string, maxWidth: number): Promise<ProviderPhoto>;
}

export interface ProviderCachePolicy {
  allowMemoryCache: boolean;
  allowRedisCache: boolean;
  allowPersistentStorage: boolean;
  allowClientPersistence: boolean;
  allowSharedCache: boolean;
  allowStaleResponses: boolean;
  maxTtlSeconds: number;
}

export const NO_PROVIDER_CACHE_POLICY: Readonly<ProviderCachePolicy> = Object.freeze({
  allowMemoryCache: false,
  allowRedisCache: false,
  allowPersistentStorage: false,
  allowClientPersistence: false,
  allowSharedCache: false,
  allowStaleResponses: false,
  maxTtlSeconds: 0,
});
