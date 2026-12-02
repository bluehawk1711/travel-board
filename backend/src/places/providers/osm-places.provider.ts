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

const NOMINATIM_BASE = 'https://nominatim.openstreetmap.org';
/** Nominatim's usage policy asks for an identifying UA and ≤ 1 req/s. */
const NOMINATIM_UA = 'Outscout/1.0 (+https://outscout.app)';
const NOMINATIM_SEARCH_LIMIT = 10;

interface NominatimPlace {
  osm_type?: 'node' | 'way' | 'relation';
  osm_id?: number;
  lat?: string;
  lon?: string;
  display_name?: string;
  name?: string;
  category?: string;
  type?: string;
  address?: Record<string, string>;
  namedetails?: Record<string, string>;
  extratags?: Record<string, string>;
}

/**
 * OpenStreetMap backend (Nominatim search + lookup).
 *
 * A free, keyless alternative to Google Places, chosen with
 * `PLACES_PROVIDER=osm`. It is deliberately narrower: no ratings, no photos
 * and no price level, so the UI degrades to name/address/category/map. Place
 * ids are namespaced as `osm:N123` / `osm:W456` / `osm:R789` so details can be
 * resolved without a second lookup table.
 */
@Injectable()
export class OsmPlacesProvider implements PlacesProvider {
  readonly name = 'osm' as const;
  private readonly logger = new Logger(OsmPlacesProvider.name);
  /** `/search` is unauthenticated; a contact address is polite if configured. */
  private readonly contact: string;

  constructor(configService: ConfigService) {
    this.contact = configService.get<string>('OSM_CONTACT_EMAIL') ?? '';
  }

  async search(
    query: string,
    options: SearchOptions = {},
  ): Promise<PlaceResult[]> {
    const params = new URLSearchParams({
      q: query,
      format: 'jsonv2',
      addressdetails: '1',
      limit: String(NOMINATIM_SEARCH_LIMIT),
    });

    // Bias to a circle around the map centre, like Google's locationBias.
    if (options.lat != null && options.lng != null) {
      const radius = options.radius ?? 5_000;
      const dLat = radius / 111_320;
      const dLng =
        radius /
        (111_320 * Math.max(Math.cos((options.lat * Math.PI) / 180), 0.01));
      params.set(
        'viewbox',
        [
          options.lng - dLng,
          options.lat + dLat,
          options.lng + dLng,
          options.lat - dLat,
        ].join(','),
      );
      params.set('bounded', '1');
    }

    const places = await this.request<NominatimPlace[]>(
      `/search?${params.toString()}`,
      MESSAGES.PLACES.SEARCH_FAILED,
    );

    return places
      .filter((place) => place.osm_id != null)
      .map((place) => this.toResult(place));
  }

  async details(placeId: string): Promise<PlaceDetails> {
    const { type, id } = OsmPlacesProvider.parsePlaceId(placeId);
    const params = new URLSearchParams({
      osm_ids: `${type}${id}`,
      format: 'jsonv2',
      addressdetails: '1',
      extratags: '1',
      namedetails: '1',
    });
    const places = await this.request<NominatimPlace[]>(
      `/lookup?${params.toString()}`,
      MESSAGES.PLACES.DETAILS_FAILED,
    );
    const place = places[0];
    if (!place) {
      throw new HttpException(
        MESSAGES.PLACES.DETAILS_FAILED,
        HttpStatus.NOT_FOUND,
      );
    }

    const result = this.toResult(place);
    const extras = place.extratags ?? {};
    const address = place.address ?? {};
    const category = place.type ?? place.category ?? null;

    return {
      ...result,
      categoryLabel: category ? OsmPlacesProvider.titleCase(category) : null,
      priceLevel: null,
      summary:
        (extras.description ??
          extras['description:en'] ??
          [address.city ?? address.town ?? address.village, address.country]
            .filter(Boolean)
            .join(', ')) ||
        null,
      websiteUri: extras.website ?? extras['contact:website'] ?? null,
      mapsUri: `https://www.openstreetmap.org/${place.osm_type}/${id}`,
      openingHours: extras.opening_hours ? [extras.opening_hours] : [],
      photos: [],
      reviews: [],
    };
  }

  /**
   * OpenStreetMap has no photo service. Clients only request a photo when the
   * search result carries a `photoName`, which OSM results never do — this is
   * a guard, not a normal path.
   */
  photo(): Promise<PlacePhoto> {
    return Promise.reject(
      new HttpException(
        MESSAGES.PLACES.PHOTO_FAILED,
        HttpStatus.NOT_IMPLEMENTED,
      ),
    );
  }

  private toResult(place: NominatimPlace): PlaceResult {
    const type = place.osm_type ?? 'node';
    const id = place.osm_id ?? 0;
    const address = place.address ?? {};
    const city =
      address.city ?? address.town ?? address.village ?? address.state;
    const name =
      place.namedetails?.name ??
      place.name ??
      place.display_name?.split(',')[0]?.trim() ??
      'Unknown place';
    const lat = place.lat != null ? Number(place.lat) : null;
    const lng = place.lon != null ? Number(place.lon) : null;

    return {
      // Namespaced so `details()` knows which Nominatim endpoint to call.
      placeId: `osm:${type[0].toUpperCase()}${id}`,
      name,
      formattedAddress: place.display_name ?? city ?? null,
      location:
        lat != null &&
        lng != null &&
        Number.isFinite(lat) &&
        Number.isFinite(lng)
          ? { lat, lng }
          : null,
      types: place.type ? [place.type] : place.category ? [place.category] : [],
      rating: null,
      userRatingCount: null,
      photoName: null,
    };
  }

  /** `osm:N123` → `{ type: 'N', id: 123 }`, rejecting anything else. */
  private static parsePlaceId(placeId: string): { type: string; id: number } {
    const match = /^osm:([NWR])(\d{1,20})$/.exec(placeId.trim());
    if (!match) {
      throw new HttpException(
        MESSAGES.PLACES.DETAILS_INVALID,
        HttpStatus.BAD_REQUEST,
      );
    }
    return { type: match[1], id: Number(match[2]) };
  }

  private static titleCase(value: string): string {
    return value
      .replace(/[_-]+/g, ' ')
      .replace(/\b\w/g, (letter) => letter.toUpperCase());
  }

  private async request<T>(path: string, errorMessage: string): Promise<T> {
    let response: Response;
    try {
      response = await fetch(`${NOMINATIM_BASE}${path}`, {
        headers: {
          'User-Agent': this.contact
            ? `${NOMINATIM_UA} ${this.contact}`
            : NOMINATIM_UA,
          Accept: 'application/json',
          'Accept-Language': 'en',
        },
      });
    } catch (err) {
      this.logger.error(`Nominatim unreachable: ${(err as Error).message}`);
      throw new HttpException(errorMessage, HttpStatus.BAD_GATEWAY);
    }

    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      this.logger.error(
        `Nominatim error: ${response.status} ${response.statusText} — ${detail.slice(0, 300)}`,
      );
      throw new HttpException(errorMessage, HttpStatus.BAD_GATEWAY);
    }

    return (await response.json()) as T;
  }
}
