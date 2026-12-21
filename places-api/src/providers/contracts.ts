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
