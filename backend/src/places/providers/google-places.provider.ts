import { HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MESSAGES } from '../../common/messages';
import type {
  PlaceDetails,
  PlacePhoto,
  PlaceResult,
  SearchOptions,
} from '../places.types';
import type { PlacesProvider } from './places-provider.interface';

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

/**
 * Google Places (New) backend. Billed per call — every method here is reached
 * only through `PlacesService`'s 24 h cache (§6 of AGENTS.md).
 */
@Injectable()
export class GooglePlacesProvider implements PlacesProvider {
  readonly name = 'google' as const;
  private readonly logger = new Logger(GooglePlacesProvider.name);
  private readonly apiKey: string;

  constructor(configService: ConfigService) {
    // Server-side only: the API key must never reach web/mobile clients.
    this.apiKey = configService.getOrThrow('GOOGLE_PLACES_API_KEY');
  }

  async search(
    query: string,
    options: SearchOptions = {},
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

  async details(placeId: string): Promise<PlaceDetails> {
    const id = GooglePlacesProvider.normalizePlaceId(placeId);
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
    return GooglePlacesProvider.toDetails(id, place);
  }

  async photo(photoName: string, maxWidthPx: number): Promise<PlacePhoto> {
    if (!GooglePlacesProvider.PHOTO_NAME_RE.test(photoName)) {
      throw new HttpException(
        MESSAGES.PLACES.PHOTO_INVALID,
        HttpStatus.BAD_REQUEST,
      );
    }
    const width = Math.min(Math.max(Math.round(maxWidthPx), 16), 2048);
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
    return { buffer, contentType };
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

  /** Photo resource names look like `places/…/photos/…` — reject anything else. */
  private static readonly PHOTO_NAME_RE =
    /^places\/[A-Za-z0-9_-]+\/photos\/[A-Za-z0-9_-]+$/;
}
