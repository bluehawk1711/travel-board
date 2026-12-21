import { createHash } from "node:crypto";
import type {
  NormalizedProviderPlace,
  PlacesProvider,
  PlacesSearchOptions,
  ProviderPhoto,
  ProviderReview,
  ProviderSearchResult,
} from "./contracts";
import { ProviderQuotaExceededError, ProviderUnavailableError } from "./errors";

const GOOGLE_ORIGIN = "https://places.googleapis.com/v1/";
const SESSION_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[47][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SAFE_PLACE_ID = /^[A-Za-z0-9_-]{1,128}$/;
const SAFE_PHOTO_NAME = /^places\/[A-Za-z0-9_-]+\/photos\/[A-Za-z0-9_-]+$/;
const AUTOCOMPLETE_FIELDS =
  "suggestions.placePrediction.placeId,suggestions.placePrediction.text.text,suggestions.placePrediction.structuredFormat.mainText.text,suggestions.placePrediction.structuredFormat.secondaryText.text,suggestions.placePrediction.types";
const SEARCH_PLACE_FIELDS =
  "places.id,places.displayName,places.formattedAddress,places.location,places.primaryType,places.types,places.addressComponents,places.photos";
const SEARCH_TEXT_FIELDS = `${SEARCH_PLACE_FIELDS},nextPageToken`;
/**
 * Detail reads are billed at the highest SKU any requested field needs, so this
 * mask is deliberately the full set the detail screen renders: identity,
 * contact, hours, rating, editorial summary, review snippets and photos.
 */
const DETAILS_FIELDS = [
  "id",
  "displayName",
  "formattedAddress",
  "location",
  "viewport",
  "primaryType",
  "primaryTypeDisplayName",
  "types",
  "addressComponents",
  "photos",
  "rating",
  "userRatingCount",
  "priceLevel",
  "websiteUri",
  "nationalPhoneNumber",
  "regularOpeningHours",
  "currentOpeningHours",
  "googleMapsUri",
  "editorialSummary",
  "reviews",
  "businessStatus",
  "utcOffsetMinutes",
].join(",");

interface GooglePlace {
  id?: unknown;
  displayName?: unknown;
  text?: unknown;
  formattedAddress?: unknown;
  location?: unknown;
  primaryType?: unknown;
  primaryTypeDisplayName?: unknown;
  types?: unknown;
  addressComponents?: unknown;
  photos?: unknown;
  rating?: unknown;
  userRatingCount?: unknown;
  priceLevel?: unknown;
  websiteUri?: unknown;
  nationalPhoneNumber?: unknown;
  regularOpeningHours?: unknown;
  currentOpeningHours?: unknown;
  googleMapsUri?: unknown;
  editorialSummary?: unknown;
  reviews?: unknown;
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
    this.timeoutMs = options.timeoutMs ?? 8_000;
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
      ...(options?.pageToken ? { pageToken: options.pageToken } : {}),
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
      SEARCH_TEXT_FIELDS,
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
      SEARCH_PLACE_FIELDS,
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

  async photo(photoName: string, maxWidth: number): Promise<ProviderPhoto> {
    if (!SAFE_PHOTO_NAME.test(photoName)) {
      throw new ProviderUnavailableError();
    }
    const width = Math.min(Math.max(Math.round(maxWidth), 64), 1600);
    const url = new URL(`${photoName}/media`, GOOGLE_ORIGIN);
    url.searchParams.set("maxWidthPx", String(width));
    url.searchParams.set("key", this.options.apiKey);
    try {
      const response = await this.fetcher(url, {
        method: "GET",
        redirect: "follow",
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      if (!response.ok) {
        await response.body?.cancel().catch(() => undefined);
        throw new ProviderUnavailableError();
      }
      const contentType =
        response.headers.get("content-type")?.split(";")[0]?.trim() ||
        "image/jpeg";
      if (!/^image\/(jpeg|png|webp|gif)$/.test(contentType)) {
        await response.body?.cancel().catch(() => undefined);
        throw new ProviderUnavailableError();
      }
      const buffer = Buffer.from(await response.arrayBuffer());
      if (!buffer.length || buffer.length > 8_000_000) {
        throw new ProviderUnavailableError();
      }
      return { buffer, contentType };
    } catch (error) {
      if (error instanceof ProviderUnavailableError) throw error;
      throw new ProviderUnavailableError();
    }
  }

  private normalizeSearch(payload: unknown): ProviderSearchResult {
    const recordPayload = record(payload);
    const places = recordPayload?.places;
    const items = Array.isArray(places)
      ? places.flatMap((place) => {
          const normalized = this.normalize(place as GooglePlace);
          return normalized ? [normalized] : [];
        })
      : [];
    const nextPageToken =
      typeof recordPayload?.nextPageToken === "string" &&
      recordPayload.nextPageToken.length <= 2048
        ? recordPayload.nextPageToken
        : null;
    return {
      provider: this.id,
      attribution: ["Google Maps"],
      items,
      ...(nextPageToken ? { nextPageToken } : {}),
    };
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
    const address = addressParts(place.addressComponents);
    const photoNames = Array.isArray(place.photos)
      ? place.photos
          .map((photo) => record(photo)?.name)
          .filter(
            (photo): photo is string =>
              typeof photo === "string" && SAFE_PHOTO_NAME.test(photo),
          )
          .slice(0, 12)
      : [];
    const photoName = photoNames[0] ?? null;
    const photoCredit = photoAuthors(place.photos);
    const rating =
      typeof place.rating === "number" && Number.isFinite(place.rating)
        ? place.rating
        : null;
    const userRatingCount =
      typeof place.userRatingCount === "number" &&
      Number.isFinite(place.userRatingCount)
        ? place.userRatingCount
        : null;
    const regularHours = weekdayDescriptions(place.regularOpeningHours);
    const currentHours = record(place.currentOpeningHours);
    const todayHours = Array.isArray(currentHours?.weekdayDescriptions)
      ? (currentHours.weekdayDescriptions.filter(
          (line): line is string => typeof line === "string",
        )[0] ?? null)
      : null;
    const reviews = Array.isArray(place.reviews)
      ? place.reviews
          .map(normalizeReview)
          .filter((review): review is ProviderReview => review !== null)
          .slice(0, 5)
      : [];
    const price = priceLevel(place.priceLevel);
    const websiteUri = safeUrl(place.websiteUri);
    const googleMapsUri = safeUrl(place.googleMapsUri);
    const phone =
      typeof place.nationalPhoneNumber === "string" &&
      place.nationalPhoneNumber.trim()
        ? place.nationalPhoneNumber.trim()
        : null;
    const primaryTypeDisplayName = localizedText(place.primaryTypeDisplayName);
    const editorialSummary = editorialText(place.editorialSummary);
    return {
      reference: { provider: this.id, providerId: id, providerType: "place" },
      name,
      location,
      formattedAddress:
        typeof place.formattedAddress === "string"
          ? place.formattedAddress
          : null,
      ...address,
      categories: [...new Set(categories)],
      attribution: ["Google Maps"],
      ...(photoName ? { photoName } : {}),
      ...(photoNames.length ? { photoNames } : {}),
      ...(photoCredit ? { photoAttribution: photoCredit } : {}),
      ...(rating !== null ? { rating } : {}),
      ...(userRatingCount !== null ? { userRatingCount } : {}),
      ...(price ? { priceLevel: price } : {}),
      ...(websiteUri ? { websiteUri } : {}),
      ...(googleMapsUri ? { googleMapsUri } : {}),
      ...(phone ? { phone } : {}),
      ...(primaryTypeDisplayName ? { primaryTypeDisplayName } : {}),
      ...(editorialSummary ? { editorialSummary } : {}),
      ...(regularHours.length ? { openingHours: regularHours.join("\n") } : {}),
      ...(typeof currentHours?.openNow === "boolean"
        ? { openNow: currentHours.openNow }
        : {}),
      ...(todayHours ? { todayHours } : {}),
      ...(reviews.length ? { reviews } : {}),
    };
  }
}

/** `regularOpeningHours.weekdayDescriptions` → one line per weekday. */
function weekdayDescriptions(value: unknown): string[] {
  const hours = record(value);
  if (!Array.isArray(hours?.weekdayDescriptions)) return [];
  return hours.weekdayDescriptions.filter(
    (line): line is string => typeof line === "string" && line.trim().length > 0,
  );
}

function editorialText(value: unknown): string | null {
  return localizedText(value);
}

/** Localized text fields arrive as `{ text, languageCode }` or a plain string. */
function localizedText(value: unknown): string | null {
  if (typeof value === "string" && value.trim()) return value.trim();
  const text = record(value)?.text;
  return typeof text === "string" && text.trim() ? text.trim() : null;
}

function safeUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:"
      ? parsed.toString()
      : null;
  } catch {
    return null;
  }
}

function priceLevel(value: unknown): string | null {
  return typeof value === "string" && value.startsWith("PRICE_LEVEL_")
    ? value
    : null;
}

/** Google requires the photographer credit whenever a photo is rendered. */
function photoAuthors(photos: unknown): string | null {
  if (!Array.isArray(photos)) return null;
  const names = photos
    .flatMap((photo) => {
      const authors = record(photo)?.authorAttributions;
      if (!Array.isArray(authors)) return [];
      return authors
        .map((author) => record(author)?.displayName)
        .filter(
          (displayName): displayName is string =>
            typeof displayName === "string" && displayName.trim().length > 0,
        );
    })
    .filter((name, index, all) => all.indexOf(name) === index)
    .slice(0, 3);
  return names.length ? names.join(" · ") : null;
}

function normalizeReview(value: unknown): ProviderReview | null {
  const review = record(value);
  const text = record(review?.text)?.text;
  if (typeof text !== "string" || !text.trim()) return null;
  const author = record(review?.authorAttribution)?.displayName;
  const rating =
    typeof review?.rating === "number" && Number.isFinite(review.rating)
      ? review.rating
      : null;
  const publishTime = review?.publishTime;
  const relative = review?.relativePublishTimeDescription;
  return {
    text: text.trim(),
    ...(typeof author === "string" && author.trim() ? { author } : {}),
    ...(rating !== null ? { rating } : {}),
    ...(typeof publishTime === "string" ? { publishedAt: publishTime } : {}),
    ...(typeof relative === "string" ? { relativeTime: relative } : {}),
  };
}

function addressParts(value: unknown): Pick<
  NormalizedProviderPlace,
  "locality" | "region" | "country" | "countryCodeIso2"
> {
  if (!Array.isArray(value)) return {};
  let locality: string | null = null;
  let region: string | null = null;
  let country: string | null = null;
  let countryCodeIso2: string | null = null;
  for (const component of value) {
    const item = record(component);
    const types = Array.isArray(item?.types)
      ? item.types.filter((entry): entry is string => typeof entry === "string")
      : [];
    const longText = typeof item?.longText === "string" ? item.longText : null;
    const shortText =
      typeof item?.shortText === "string" ? item.shortText : null;
    if (types.includes("locality") && longText) locality = longText;
    if (types.includes("administrative_area_level_1") && longText) {
      region = longText;
    }
    if (types.includes("country")) {
      if (longText) country = longText;
      if (shortText && /^[A-Za-z]{2}$/.test(shortText)) {
        countryCodeIso2 = shortText.toUpperCase();
      }
    }
  }
  return {
    ...(locality ? { locality } : {}),
    ...(region ? { region } : {}),
    ...(country ? { country } : {}),
    ...(countryCodeIso2 ? { countryCodeIso2 } : {}),
  };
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
