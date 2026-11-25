import { CACHE_MANAGER } from '@nestjs/cache-manager';
import {
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Cache } from 'cache-manager';
import { MESSAGES } from '../common/messages';

/** A fetched Places photo: raw bytes + the upstream content type. */
export interface PlacePhoto {
  buffer: Buffer;
  contentType: string;
}

/** 24h — Places API responses are immutable and billed per call. */
const PLACES_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

const PLACES_FIELD_MASK = [
  'places.id',
  'places.displayName',
  'places.formattedAddress',
  'places.location',
  'places.types',
  'places.rating',
  'places.userRatingCount',
  'places.photos',
].join(',');

/**
 * Details-card fields: one Place Details call covers everything the place
 * sheet renders (address, category, rating, price, hours, photos, summary,
 * review snippets), so a cache miss bills Google exactly once per place/day.
 */
const PLACES_DETAILS_FIELD_MASK = [
  'places.id',
  'places.displayName',
  'places.formattedAddress',
  'places.location',
  'places.types',
  'places.primaryTypeDisplayName',
  'places.rating',
  'places.userRatingCount',
  'places.priceLevel',
  'places.googleMapsUri',
  'places.websiteUri',
  'places.editorialSummary',
  'places.regularOpeningHours',
  'places.photos',
  'places.reviews',
].join(',');

export interface PlaceResult {
  placeId: string;
  name: string;
  formattedAddress: string | null;
  location: { lat: number; lng: number } | null;
  types: string[];
  rating: number | null;
  userRatingCount: number | null;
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
  /** Human category label, e.g. "Cafe" (primaryTypeDisplayName). */
  categoryLabel: string | null;
  rating: number | null;
  userRatingCount: number | null;
  /** Google enum, e.g. `PRICE_LEVEL_MODERATE`. */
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

interface SearchOptions {
  lat?: number;
  lng?: number;
  radius?: number;
}

interface GooglePlaceRaw {
  id: string;
  displayName?: { text?: string };
  formattedAddress?: string;
  location?: { latitude?: number; longitude?: number };
  types?: string[];
  rating?: number;
  userRatingCount?: number;
  photos?: Array<{ name?: string }>;
}

interface GooglePlaceDetailsRaw extends GooglePlaceRaw {
  primaryTypeDisplayName?: { text?: string };
  priceLevel?: string;
  googleMapsUri?: string;
  websiteUri?: string;
  editorialSummary?: { text?: string };
  regularOpeningHours?: { weekdayDescriptions?: string[] };
  reviews?: Array<{
    authorAttribution?: { displayName?: string };
    rating?: number;
    text?: { text?: string };
    publishTime?: string;
  }>;
}

@Injectable()
export class PlacesService {
  private readonly logger = new Logger(PlacesService.name);
  private readonly apiKey: string;

  constructor(
    private readonly configService: ConfigService,
    @Inject(CACHE_MANAGER) private readonly cacheManager: Cache,
  ) {
    // Server-side only: the API key must never reach web/mobile clients.
    this.apiKey = this.configService.getOrThrow('GOOGLE_PLACES_API_KEY');
  }

  /** Cache-aside: read Redis-backed cache, on miss call Google and populate (24h TTL). */
  async searchText(
    query: string,
    options: SearchOptions = {},
  ): Promise<PlaceResult[]> {
    const cacheKey = this.cacheKey(query, options);

    const cached = await this.cacheManager.get<PlaceResult[]>(cacheKey);
    if (cached) {
      return cached;
    }

    const results = await this.fetchFromGoogle(query, options);
    await this.cacheManager.set(cacheKey, results, PLACES_CACHE_TTL_MS);
    return results;
  }

  private async fetchFromGoogle(
    query: string,
    options: SearchOptions,
  ): Promise<PlaceResult[]> {
    const url = 'https://places.googleapis.com/v1/places:searchText';
    const body: Record<string, unknown> = { textQuery: query };

    if (options.lat != null && options.lng != null) {
      body.locationBias = {
        circle: {
          center: { latitude: options.lat, longitude: options.lng },
          radius: options.radius ?? 1_000,
        },
      };
    }

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': this.apiKey,
        'X-Goog-FieldMask': PLACES_FIELD_MASK,
      },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      this.logger.error(
        `Google Places API error: ${response.status} ${response.statusText} — ${detail.slice(0, 500)}`,
      );
      throw new HttpException(
        MESSAGES.PLACES.SEARCH_FAILED,
        HttpStatus.BAD_GATEWAY,
      );
    }

    const data = (await response.json()) as { places?: GooglePlaceRaw[] };
    return (data.places ?? []).map((place) => ({
      placeId: place.id,
      name: place.displayName?.text ?? 'Unknown place',
      formattedAddress: place.formattedAddress ?? null,
      location:
        place.location?.latitude != null && place.location.longitude != null
          ? { lat: place.location.latitude, lng: place.location.longitude }
          : null,
      types: place.types ?? [],
      rating: place.rating ?? null,
      userRatingCount: place.userRatingCount ?? null,
      photoName: place.photos?.[0]?.name ?? null,
    }));
  }

  /**
   * Place Details (New) aggregated into one card and cached for 24h
   * (cache-aside, same tiered Redis-backed cache as search): repeat views
   * of a place never reach Google.
   */
  async getDetails(placeId: string): Promise<PlaceDetails> {
    const id = PlacesService.normalizePlaceId(placeId);
    const cacheKey = `places:details:${id}`;

    const cached = await this.cacheManager.get<PlaceDetails>(cacheKey);
    if (cached) {
      return cached;
    }

    const url = `https://places.googleapis.com/v1/places/${encodeURIComponent(id)}`;
    const response = await fetch(url, {
      headers: {
        'X-Goog-Api-Key': this.apiKey,
        'X-Goog-FieldMask': PLACES_DETAILS_FIELD_MASK,
      },
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      this.logger.error(
        `Google Place Details error: ${response.status} ${response.statusText} — ${detail.slice(0, 500)}`,
      );
      throw new HttpException(
        MESSAGES.PLACES.DETAILS_FAILED,
        HttpStatus.BAD_GATEWAY,
      );
    }

    const place = (await response.json()) as GooglePlaceDetailsRaw;
    const details = PlacesService.toDetails(id, place);
    await this.cacheManager.set(cacheKey, details, PLACES_CACHE_TTL_MS);
    return details;
  }

  /** Accepts a bare place id (`ChIJ…`) or a `places/ChIJ…` resource name. */
  private static normalizePlaceId(placeId: string): string {
    const id = placeId.startsWith('places/')
      ? placeId.slice('places/'.length)
      : placeId;
    if (!/^[A-Za-z0-9_-]{6,128}$/.test(id)) {
      throw new HttpException(
        MESSAGES.PLACES.DETAILS_INVALID,
        HttpStatus.BAD_REQUEST,
      );
    }
    return id;
  }

  private static toDetails(
    id: string,
    place: GooglePlaceDetailsRaw,
  ): PlaceDetails {
    return {
      placeId: id,
      name: place.displayName?.text ?? 'Unknown place',
      formattedAddress: place.formattedAddress ?? null,
      location:
        place.location?.latitude != null && place.location.longitude != null
          ? { lat: place.location.latitude, lng: place.location.longitude }
          : null,
      types: place.types ?? [],
      categoryLabel: place.primaryTypeDisplayName?.text ?? null,
      rating: place.rating ?? null,
      userRatingCount: place.userRatingCount ?? null,
      priceLevel: place.priceLevel ?? null,
      summary: place.editorialSummary?.text ?? null,
      websiteUri: place.websiteUri ?? null,
      mapsUri: place.googleMapsUri ?? null,
      openingHours: (
        place.regularOpeningHours?.weekdayDescriptions ?? []
      ).slice(0, 7),
      photos: (place.photos ?? [])
        .map((photo) => photo.name)
        .filter((name): name is string => !!name)
        .slice(0, 6),
      reviews: (place.reviews ?? [])
        .slice(0, 3)
        .map((review) => ({
          author: review.authorAttribution?.displayName ?? null,
          rating: review.rating ?? null,
          text: (review.text?.text ?? '').slice(0, 400),
          publishedAt: review.publishTime ?? null,
        }))
        .filter((review) => review.text.length > 0),
    };
  }

  private cacheKey(query: string, options: SearchOptions): string {
    const base = `places:text:${encodeURIComponent(query.trim().toLowerCase())}`;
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

  /** Photo resource names look like `places/…/photos/…` — reject anything else. */
  private static readonly PHOTO_NAME_RE =
    /^places\/[A-Za-z0-9_-]+\/photos\/[A-Za-z0-9_-]+$/;

  async getPhoto(photoName: string, maxWidthPx = 800): Promise<PlacePhoto> {
    if (!PlacesService.PHOTO_NAME_RE.test(photoName)) {
      throw new HttpException(
        MESSAGES.PLACES.PHOTO_INVALID,
        HttpStatus.BAD_REQUEST,
      );
    }

    const width = Math.min(Math.max(Math.round(maxWidthPx), 16), 2048);
    const cacheKey = `${photoName}@${width}`;
    const cached = this.photoCache.get(cacheKey);
    if (cached) {
      // Refresh LRU recency.
      this.photoCache.delete(cacheKey);
      this.photoCache.set(cacheKey, cached);
      return cached;
    }

    const url =
      `https://places.googleapis.com/v1/${photoName}/media` +
      `?maxWidthPx=${width}&key=${this.apiKey}`;

    const response = await fetch(url, { redirect: 'follow' });
    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      this.logger.error(
        `Places photo error: ${response.status} ${response.statusText} — ${detail.slice(0, 300)}`,
      );
      throw new HttpException(
        MESSAGES.PLACES.PHOTO_FAILED,
        HttpStatus.BAD_GATEWAY,
      );
    }

    const contentType = response.headers.get('content-type') ?? 'image/jpeg';
    const buffer = Buffer.from(await response.arrayBuffer());
    const photo: PlacePhoto = { buffer, contentType };

    // Bounded LRU: drop the oldest entry once at capacity.
    if (this.photoCache.size >= PlacesService.PHOTO_CACHE_MAX_ENTRIES) {
      const oldest = this.photoCache.keys().next();
      if (!oldest.done) this.photoCache.delete(oldest.value);
    }
    this.photoCache.set(cacheKey, photo);
    return photo;
  }
}
