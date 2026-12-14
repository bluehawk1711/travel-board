import { createHash } from "node:crypto";
import type {
  NormalizedProviderPlace,
  PlacesProvider,
  PlacesSearchOptions,
  ProviderSearchResult,
} from "./contracts";
import { ProviderQuotaExceededError, ProviderUnavailableError } from "./errors";

const GOOGLE_ORIGIN = "https://places.googleapis.com/v1/";
const SESSION_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[47][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SAFE_PLACE_ID = /^[A-Za-z0-9_-]{1,128}$/;
const AUTOCOMPLETE_FIELDS =
  "suggestions.placePrediction.placeId,suggestions.placePrediction.text.text,suggestions.placePrediction.structuredFormat.mainText.text,suggestions.placePrediction.structuredFormat.secondaryText.text,suggestions.placePrediction.types";
const SEARCH_FIELDS =
  "places.id,places.displayName,places.formattedAddress,places.location,places.primaryType,places.types";
const DETAILS_FIELDS =
  "id,displayName,formattedAddress,location,primaryType,types";

interface GooglePlace {
  id?: unknown;
  displayName?: unknown;
  text?: unknown;
  formattedAddress?: unknown;
  location?: unknown;
  primaryType?: unknown;
  types?: unknown;
}

export interface GooglePlacesProviderOptions {
  apiKey: string;
  reserveRequest: (
    userId: string,
    operation: "suggest" | "discover" | "nearby" | "details",
  ) => Promise<boolean>;
  fetcher?: typeof fetch;
  timeoutMs?: number;
}

/** Google Places API (New) adapter. All provider data is transient and no-store. */
export class GooglePlacesProvider implements PlacesProvider {
  readonly id = "google";
  private readonly fetcher: typeof fetch;
  private readonly timeoutMs: number;

  constructor(private readonly options: GooglePlacesProviderOptions) {
    this.fetcher = options.fetcher ?? fetch;
    this.timeoutMs = options.timeoutMs ?? 1_500;
  }

  async suggest(
    query: string,
    sessionId: string,
    userId: string,
    options?: PlacesSearchOptions,
  ): Promise<ProviderSearchResult> {
    this.validateFlow(sessionId, userId);
    if (!query.trim() || query.length > 200) {
      throw new ProviderUnavailableError();
    }
    await this.reserve(userId, "suggest");
    const body = {
      input: query.trim(),
      sessionToken: scopeSessionId(sessionId, userId, this.options.apiKey),
      ...(options?.countryCodeIso2
        ? { regionCode: autocompleteRegionCode(options.countryCodeIso2) }
        : {}),
      ...(options?.language ? { languageCode: options.language } : {}),
      ...(options?.latitude !== undefined && options.longitude !== undefined
        ? {
            locationBias: {
              circle: {
                center: {
                  latitude: options.latitude,
                  longitude: options.longitude,
                },
                radius: Math.min(options.radiusMeters ?? 50_000, 50_000),
              },
            },
          }
        : {}),
    };
    const payload = await this.request(
      "places:autocomplete",
      AUTOCOMPLETE_FIELDS,
      body,
    );
    const suggestions = record(payload)?.suggestions;
    const items = Array.isArray(suggestions)
      ? suggestions.flatMap((suggestion) => {
          const prediction = record(suggestion)?.placePrediction;
          const id = record(prediction)?.placeId;
          const text = record(record(prediction)?.text)?.text;
          const structured = record(prediction)?.structuredFormat;
          const mainText = record(record(structured)?.mainText)?.text;
          const secondaryText = record(record(structured)?.secondaryText)?.text;
          const categories = record(prediction)?.types;
          if (
            typeof id !== "string" ||
            typeof (mainText ?? text) !== "string"
          ) {
            return [];
          }
          const normalized = this.normalize({
            id,
            displayName: { text: mainText ?? text },
            formattedAddress: secondaryText,
            types: categories,
          });
          return normalized ? [normalized] : [];
        })
      : [];
    return { provider: this.id, attribution: ["Google Maps"], items };
  }

  async discover(
    query: string,
    sessionId: string,
    userId: string,
    options?: PlacesSearchOptions,
  ): Promise<ProviderSearchResult> {
    this.validateFlow(sessionId, userId);
    if (!query.trim() || query.length > 200) {
      throw new ProviderUnavailableError();
    }
    if (options?.includedTypes?.length) {
      throw new ProviderUnavailableError();
    }
    await this.reserve(userId, "discover");
    const body: Record<string, unknown> = {
      textQuery: query.trim(),
      pageSize: Math.min(options?.maxResults ?? 20, 20),
      ...(options?.countryCodeIso2
        ? { regionCode: options.countryCodeIso2.toUpperCase() }
        : {}),
      ...(options?.language ? { languageCode: options.language } : {}),
      ...(options?.latitude !== undefined && options.longitude !== undefined
        ? {
            locationBias: {
              circle: {
                center: {
                  latitude: options.latitude,
                  longitude: options.longitude,
                },
                radius: Math.min(options.radiusMeters ?? 50_000, 50_000),
              },
            },
          }
        : {}),
    };
    const payload = await this.request(
      "places:searchText",
      SEARCH_FIELDS,
      body,
    );
    return this.normalizeSearch(payload);
  }

  async nearby(
    includedTypes: string[],
    sessionId: string,
    userId: string,
    options: PlacesSearchOptions,
  ): Promise<ProviderSearchResult> {
    this.validateFlow(sessionId, userId);
    if (
      options.latitude === undefined ||
      options.longitude === undefined ||
      options.radiusMeters === undefined ||
      !Array.isArray(includedTypes) ||
      includedTypes.length < 1 ||
      includedTypes.length > 5 ||
      includedTypes.some((type) => !/^[a-z][a-z0-9_]{0,63}$/.test(type))
    ) {
      throw new ProviderUnavailableError();
    }
    await this.reserve(userId, "nearby");
    const body = {
      includedTypes,
      maxResultCount: Math.min(options.maxResults ?? 20, 20),
      locationRestriction: {
        circle: {
          center: {
            latitude: options.latitude,
            longitude: options.longitude,
          },
          radius: Math.min(options.radiusMeters, 50_000),
        },
      },
      ...(options.countryCodeIso2
        ? { regionCode: options.countryCodeIso2.toUpperCase() }
        : {}),
      ...(options.language ? { languageCode: options.language } : {}),
    };
    const payload = await this.request(
      "places:searchNearby",
      SEARCH_FIELDS,
      body,
    );
    return this.normalizeSearch(payload);
  }

  async details(
    type: string,
    id: string,
    sessionId: string,
    userId: string,
  ): Promise<NormalizedProviderPlace> {
    this.validateFlow(sessionId, userId);
    if (type !== "place" || !SAFE_PLACE_ID.test(id)) {
      throw new ProviderUnavailableError();
    }
    await this.reserve(userId, "details");
    const url = new URL(`places/${encodeURIComponent(id)}`, GOOGLE_ORIGIN);
    // Details ends the corresponding Autocomplete session. The token is never stored.
    url.searchParams.set(
      "sessionToken",
      scopeSessionId(sessionId, userId, this.options.apiKey),
    );
    const payload = await this.requestUrl(url, DETAILS_FIELDS);
    const normalized = this.normalize(payload as GooglePlace);
    if (!normalized) throw new ProviderUnavailableError();
    return normalized;
  }

  private normalizeSearch(payload: unknown): ProviderSearchResult {
    const places = record(payload)?.places;
    const items = Array.isArray(places)
      ? places.flatMap((place) => {
          const normalized = this.normalize(place as GooglePlace);
          return normalized ? [normalized] : [];
        })
      : [];
    return { provider: this.id, attribution: ["Google Maps"], items };
  }

  private async reserve(
    userId: string,
    operation: "suggest" | "discover" | "nearby" | "details",
  ) {
    let reserved: boolean;
    try {
      reserved = await this.options.reserveRequest(userId, operation);
    } catch {
      throw new ProviderUnavailableError();
    }
    if (!reserved) throw new ProviderQuotaExceededError();
  }

  private validateFlow(sessionId: string, userId: string) {
    if (!SESSION_ID.test(sessionId) || !SESSION_ID.test(userId)) {
      throw new ProviderUnavailableError();
    }
  }

  private request(path: string, fieldMask: string, body: object) {
    return this.requestUrl(
      new URL(`./${path}`, GOOGLE_ORIGIN),
      fieldMask,
      body,
    );
  }

  private async requestUrl(url: URL, fieldMask: string, body?: object) {
    try {
      const response = await this.fetcher(url, {
        method: body ? "POST" : "GET",
        headers: {
          "X-Goog-Api-Key": this.options.apiKey,
          "X-Goog-FieldMask": fieldMask,
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
        redirect: "error",
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      if (!response.ok) {
        await response.body?.cancel().catch(() => undefined);
        throw new ProviderUnavailableError();
      }
      return await response.json();
    } catch (error) {
      if (error instanceof ProviderUnavailableError) throw error;
      throw new ProviderUnavailableError();
    }
  }

  private normalize(place: GooglePlace): NormalizedProviderPlace | null {
    const id = typeof place.id === "string" ? place.id : "";
    const displayName = record(place.displayName)?.text;
    const fallbackText = record(place.text)?.text;
    const name =
      typeof displayName === "string"
        ? displayName.trim()
        : typeof fallbackText === "string"
          ? fallbackText.trim()
          : "";
    if (!SAFE_PLACE_ID.test(id) || !name) return null;
    const point = record(place.location);
    const location =
      typeof point?.latitude === "number" &&
      typeof point.longitude === "number" &&
      point.latitude >= -90 &&
      point.latitude <= 90 &&
      point.longitude >= -180 &&
      point.longitude <= 180
        ? { latitude: point.latitude, longitude: point.longitude }
        : null;
    const categories = [
      ...(typeof place.primaryType === "string" ? [place.primaryType] : []),
      ...(Array.isArray(place.types)
        ? place.types.filter((type): type is string => typeof type === "string")
        : []),
    ];
    return {
      reference: { provider: this.id, providerId: id, providerType: "place" },
      name,
      location,
      formattedAddress:
        typeof place.formattedAddress === "string"
          ? place.formattedAddress
          : null,
      categories: [...new Set(categories)],
      attribution: ["Google Maps"],
    };
  }
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function autocompleteRegionCode(countryCodeIso2: string): string {
  const code = countryCodeIso2.toLowerCase();
  // Autocomplete uses ccTLD-style region codes; the UK is the notable ISO difference.
  return code === "gb" ? "uk" : code;
}

function scopeSessionId(
  sessionId: string,
  userId: string,
  key: string,
): string {
  const bytes = createHash("sha256")
    .update(`${key}:${userId}:${sessionId}`)
    .digest()
    .subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
