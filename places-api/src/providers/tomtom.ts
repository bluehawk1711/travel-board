import { createHash } from "node:crypto";
import type {
  NormalizedProviderPlace,
  PlacesProvider,
  PlacesSearchOptions,
  ProviderSearchResult,
} from "./contracts";
import { ProviderQuotaExceededError, ProviderUnavailableError } from "./errors";
import type { PaidPlacesOperation } from "./tomtom-usage";
export { ProviderQuotaExceededError, ProviderUnavailableError } from "./errors";

const TOMTOM_ORIGIN = "https://api.tomtom.com";
const SESSION_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[47][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DETAILS_PATH_TYPE: Record<string, string> = {
  poi: "pois",
  address: "addresses",
  street: "streets",
  intersection: "intersections",
  area: "areas",
};
const SAFE_ID = /^[A-Za-z0-9_-]{1,128}$/;

interface TomTomResult {
  id?: unknown;
  type?: unknown;
  title?: unknown;
  subtitles?: unknown;
  poiTypes?: unknown;
  address?: unknown;
  position?: unknown;
}

interface TomTomPayload {
  results?: unknown;
}

export interface TomTomProviderOptions {
  apiKey: string;
  reserveRequest: (
    userId: string,
    operation: PaidPlacesOperation,
  ) => Promise<boolean>;
  fetcher?: typeof fetch;
  timeoutMs?: number;
}

export class TomTomPlacesProvider implements PlacesProvider {
  readonly id = "tomtom";
  private readonly fetcher: typeof fetch;
  private readonly timeoutMs: number;

  constructor(private readonly options: TomTomProviderOptions) {
    this.fetcher = options.fetcher ?? fetch;
    this.timeoutMs = options.timeoutMs ?? 5_000;
  }

  suggest(
    query: string,
    sessionId: string,
    userId: string,
    options?: PlacesSearchOptions,
  ) {
    return this.postSearch("suggest", query, sessionId, userId, options);
  }

  discover(
    query: string,
    sessionId: string,
    userId: string,
    options?: PlacesSearchOptions,
  ) {
    return this.postSearch("discover", query, sessionId, userId, options);
  }

  async details(type: string, id: string, sessionId: string, userId: string) {
    this.validateFlow(sessionId, userId);
    const pathType = DETAILS_PATH_TYPE[type];
    if (!pathType || !SAFE_ID.test(id)) {
      throw new ProviderUnavailableError("TomTom details input is invalid");
    }
    await this.reserve(userId, "details");
    const payload = await this.request(
      `/maps/orbis/places/details/${pathType}/${encodeURIComponent(id)}`,
      sessionId,
      userId,
    );
    const normalized = this.normalize(payload as TomTomResult);
    if (!normalized) throw new ProviderUnavailableError();
    return normalized;
  }

  private async postSearch(
    operation: "suggest" | "discover",
    query: string,
    sessionId: string,
    userId: string,
    options?: PlacesSearchOptions,
  ): Promise<ProviderSearchResult> {
    this.validateFlow(sessionId, userId);
    if (!query.trim() || query.length > 200) {
      throw new ProviderUnavailableError("TomTom search query is invalid");
    }
    await this.reserve(userId, operation);
    const coordinates =
      options?.latitude !== undefined && options.longitude !== undefined
        ? [options.longitude, options.latitude]
        : undefined;
    const filters: Record<string, unknown> = {};
    if (options?.countryCodeIso2) {
      filters.countryCodesIso2 = [options.countryCodeIso2.toUpperCase()];
    }
    if (coordinates && options?.radiusMeters) {
      filters.geometry = {
        type: "circle",
        center: coordinates,
        radiusInMeters: options.radiusMeters,
      };
    }
    const body: Record<string, unknown> = {
      query: query.trim(),
      ...(coordinates
        ? {
            origin: { type: "point", coordinates },
            preferences: { geometry: { type: "point", coordinates } },
          }
        : {}),
      ...(Object.keys(filters).length ? { filters } : {}),
      ...(options?.maxResults ? { maxResults: options.maxResults } : {}),
    };
    const payload = await this.request(
      `/maps/orbis/places/${operation}`,
      sessionId,
      userId,
      body,
      options?.language,
    );
    const results =
      payload && typeof payload === "object" && "results" in payload
        ? (payload as TomTomPayload).results
        : undefined;
    const items = Array.isArray(results)
      ? results
          .filter((result): result is TomTomResult =>
            Boolean(result && typeof result === "object"),
          )
          .filter((result) => result.type !== "discoverAction")
          .flatMap((result) => {
            const normalized = this.normalize(result);
            return normalized ? [normalized] : [];
          })
      : [];
    return { provider: this.id, attribution: ["TomTom"], items };
  }

  private async reserve(userId: string, operation: PaidPlacesOperation) {
    let reserved: boolean;
    try {
      reserved = await this.options.reserveRequest(userId, operation);
    } catch {
      throw new ProviderUnavailableError("TomTom usage accounting failed");
    }
    if (!reserved) {
      throw new ProviderQuotaExceededError();
    }
  }

  private validateFlow(sessionId: string, userId: string) {
    if (!SESSION_ID.test(sessionId) || !SAFE_ID.test(userId)) {
      throw new ProviderUnavailableError("TomTom session or user is invalid");
    }
  }

  private async request(
    path: string,
    sessionId: string,
    userId: string,
    body?: Record<string, unknown>,
    language?: string,
  ): Promise<unknown> {
    const scopedSessionId = scopeSessionId(
      sessionId,
      userId,
      this.options.apiKey,
    );
    const headers = {
      "TomTom-Api-Key": this.options.apiKey,
      "TomTom-Api-Version": "3",
      // Orbis Suggest omits geometry by design. Position is available from
      // Details, requested only after a user selects a result.
      Attributes: path.endsWith("/suggest")
        ? "results(id,type,title,subtitles,poiTypes,address)"
        : body
          ? "results(id,type,title,subtitles,poiTypes,position,address)"
          : "id,type,title,subtitles,poiTypes,position,address",
      ...(body ? { "Content-Type": "application/json" } : {}),
      "Session-Id": scopedSessionId,
      ...(language ? { "Accept-Language": language } : {}),
    };
    try {
      const response = await this.fetcher(new URL(path, TOMTOM_ORIGIN), {
        method: body ? "POST" : "GET",
        headers,
        ...(body ? { body: JSON.stringify(body) } : {}),
        redirect: "error",
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      if (!response.ok) {
        await response.body?.cancel().catch(() => undefined);
        throw new ProviderUnavailableError(
          `TomTom API returned HTTP ${response.status}`,
        );
      }
      return await response.json();
    } catch (error) {
      if (error instanceof ProviderUnavailableError) throw error;
      throw new ProviderUnavailableError(
        error instanceof Error && error.name === "TimeoutError"
          ? "TomTom API request timed out"
          : "TomTom API request failed",
      );
    }
  }

  private normalize(result: TomTomResult): NormalizedProviderPlace | null {
    const resultId = typeof result.id === "string" ? result.id : "";
    const resultType = typeof result.type === "string" ? result.type : "";
    const name = typeof result.title === "string" ? result.title.trim() : "";
    if (
      !SAFE_ID.test(resultId) ||
      !DETAILS_PATH_TYPE[resultType] ||
      name.length === 0
    ) {
      return null;
    }
    const subtitles = Array.isArray(result.subtitles)
      ? result.subtitles.filter(
          (part): part is string => typeof part === "string",
        )
      : [];
    const address =
      result.address && typeof result.address === "object"
        ? (result.address as Record<string, unknown>)
        : undefined;
    const coordinates =
      result.position &&
      typeof result.position === "object" &&
      "coordinates" in result.position
        ? (result.position as { coordinates?: unknown }).coordinates
        : undefined;
    const location =
      Array.isArray(coordinates) &&
      coordinates.length >= 2 &&
      typeof coordinates[0] === "number" &&
      typeof coordinates[1] === "number"
        ? { longitude: coordinates[0], latitude: coordinates[1] }
        : null;
    const categories = Array.isArray(result.poiTypes)
      ? result.poiTypes.flatMap((category) => {
          if (!category || typeof category !== "object") return [];
          const name = (category as Record<string, unknown>).name;
          return typeof name === "string" ? [name] : [];
        })
      : [];
    const addressParts = [
      address?.street,
      address?.houseNumber,
      address?.municipality,
      address?.country,
    ].filter((part): part is string => typeof part === "string");
    return {
      reference: {
        provider: this.id,
        providerId: resultId,
        providerType: resultType,
      },
      name,
      location,
      formattedAddress: subtitles.length
        ? subtitles.join(", ")
        : addressParts.length
          ? addressParts.join(", ")
          : null,
      locality:
        typeof address?.municipality === "string"
          ? address.municipality
          : null,
      region:
        typeof address?.countrySubdivision === "string"
          ? address.countrySubdivision
          : typeof address?.countrySubdivisionName === "string"
            ? address.countrySubdivisionName
            : null,
      country:
        typeof address?.country === "string" ? address.country : null,
      countryCodeIso2:
        typeof address?.countryCodeIso2 === "string"
          ? address.countryCodeIso2
          : typeof address?.countryCode === "string"
            ? address.countryCode
            : null,
      categories,
      attribution: ["TomTom"],
    };
  }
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
