import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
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

/**
 * Places facade.
 *
 * Picks the active backend from `PLACES_PROVIDER` (`google` | `osm`).
 * Google Places is the primary provider; OpenStreetMap is the fallback.
 * Responses are not cached.
 */
@Injectable()
export class PlacesService {
  private readonly logger = new Logger(PlacesService.name);
  private readonly provider: PlacesProvider;

  constructor(configService: ConfigService) {
    const requested = (
      configService.get<string>('PLACES_PROVIDER') ?? 'google'
    ).toLowerCase();

    if (
      requested === 'google' &&
      configService.get<string>('GOOGLE_PLACES_API_KEY')?.trim()
    ) {
      this.provider = new GooglePlacesProvider(configService);
    } else {
      this.provider = new OsmPlacesProvider(configService);
    }
    this.logger.log(`Places provider: ${this.provider.name}`);
  }

  /** Active provider — surfaced for health checks and logging. */
  get providerName(): PlacesProviderName {
    return this.provider.name;
  }

  async searchText(
    query: string,
    options: SearchOptions = {},
  ): Promise<PlaceResult[]> {
    return this.provider.search(query, options);
  }

  async getDetails(placeId: string): Promise<PlaceDetails> {
    return this.provider.details(placeId);
  }

  // ── Photo proxy ────────────────────────────────────────────
  // Photos are fetched server-side so the Places key never reaches clients.
  // Responses are not cached; photo routes return Cache-Control: no-store.

  async getPhoto(photoName: string, maxWidthPx = 800): Promise<PlacePhoto> {
    const width = Math.min(Math.max(Math.round(maxWidthPx), 16), 2048);
    return this.provider.photo(photoName, width);
  }
}
