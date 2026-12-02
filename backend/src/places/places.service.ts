import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Cache } from 'cache-manager';
import { GooglePlacesProvider } from './providers/google-places.provider';
import { OsmPlacesProvider } from './providers/osm-places.provider';
import type { PlacesProvider } from './providers/places-provider.interface';
import type {
  PlaceDetails,
  PlacePhoto,
  PlaceResult,
  PlacesProviderName,
  SearchOptions,
} from './places.types';

// Re-exported so controllers and tests keep importing their types from here.
export type {
  PlaceDetails,
  PlaceDetailsReview,
  PlacePhoto,
  PlaceResult,
  PlacesProviderName,
  SearchOptions,
} from './places.types';

/** 24h — Places API responses are immutable and billed per call. */
const PLACES_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

/**
 * Places facade.
 *
 * Two responsibilities, and nothing else:
 *   1. Pick the active backend from `PLACES_PROVIDER` (`google` | `osm`).
 *   2. Cache every response for 24 h so a repeat view never bills Google and
 *      Nominatim's 1 req/s policy is respected.
 *
 * Providers own their wire format and validation; this file owns caching and
 * the public contract (`searchText` / `getDetails` / `getPhoto`).
 */
@Injectable()
export class PlacesService {
  private readonly logger = new Logger(PlacesService.name);
  private readonly provider: PlacesProvider;

  constructor(
    configService: ConfigService,
    @Inject(CACHE_MANAGER) private readonly cacheManager: Cache,
  ) {
    const requested = (
      configService.get<string>('PLACES_PROVIDER') ?? 'google'
    ).toLowerCase();

    if (requested === 'osm') {
      this.provider = new OsmPlacesProvider(configService);
    } else {
      // Unknown values fall back to Google rather than failing boot: a typo in
      // an env var must not take the API down.
      if (requested !== 'google') {
        this.logger.warn(
          `Unknown PLACES_PROVIDER "${requested}" — using google`,
        );
      }
      this.provider = new GooglePlacesProvider(configService);
    }
    this.logger.log(`Places provider: ${this.provider.name}`);
  }

  /** Active provider — surfaced for health checks and logging. */
  get providerName(): PlacesProviderName {
    return this.provider.name;
  }

  /** Cache-aside: read the tiered cache, on miss call the provider (24h TTL). */
  async searchText(
    query: string,
    options: SearchOptions = {},
  ): Promise<PlaceResult[]> {
    const cacheKey = this.cacheKey(query, options);

    const cached = await this.cacheManager.get<PlaceResult[]>(cacheKey);
    if (cached) {
      return cached;
    }

    const results = await this.provider.search(query, options);
    await this.cacheManager.set(cacheKey, results, PLACES_CACHE_TTL_MS);
    return results;
  }

  /**
   * Place Details aggregated into one card and cached for 24h: repeat views of
   * a place never reach the provider.
   */
  async getDetails(placeId: string): Promise<PlaceDetails> {
    // `places/ChIJ…` resource names and bare ids share one cache entry.
    const id = placeId.trim().replace(/^places\//, '');
    const cacheKey = `places:details:${this.provider.name}:${id}`;

    const cached = await this.cacheManager.get<PlaceDetails>(cacheKey);
    if (cached) {
      return cached;
    }

    const details = await this.provider.details(placeId);
    await this.cacheManager.set(cacheKey, details, PLACES_CACHE_TTL_MS);
    return details;
  }

  private cacheKey(query: string, options: SearchOptions): string {
    const base = `places:text:${this.provider.name}:${encodeURIComponent(
      query.trim().toLowerCase(),
    )}`;
    if (options.lat != null && options.lng != null) {
      return `${base}:${options.lat},${options.lng}:${options.radius ?? 1_000}`;
    }
    return base;
  }

  // ── Photo proxy ────────────────────────────────────────────
  // Photos are fetched server-side so the Places key never reaches clients.
  // Resolved bytes live in a small bounded in-process cache (hot photos only)
  // and are served to clients with a long Cache-Control so the mobile/web
  // image layers cache to disk — this keeps binary blobs out of Upstash Redis
  // (§6: never store unbounded data) while still absorbing repeat views.

  private static readonly PHOTO_CACHE_MAX_ENTRIES = 64;
  private readonly photoCache = new Map<string, PlacePhoto>();

  async getPhoto(photoName: string, maxWidthPx = 800): Promise<PlacePhoto> {
    const width = Math.min(Math.max(Math.round(maxWidthPx), 16), 2048);
    const cacheKey = `${this.provider.name}:${photoName}@${width}`;
    const cached = this.photoCache.get(cacheKey);
    if (cached) {
      // Refresh LRU recency.
      this.photoCache.delete(cacheKey);
      this.photoCache.set(cacheKey, cached);
      return cached;
    }

    const photo = await this.provider.photo(photoName, width);

    // Bounded LRU: drop the oldest entry once at capacity.
    if (this.photoCache.size >= PlacesService.PHOTO_CACHE_MAX_ENTRIES) {
      const oldest = this.photoCache.keys().next();
      if (!oldest.done) this.photoCache.delete(oldest.value);
    }
    this.photoCache.set(cacheKey, photo);
    return photo;
  }
}
