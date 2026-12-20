import { API_URL, ApiError, authFetch } from "./api";

export function isLocalCatalogPhoto(url: string): boolean {
  return /^http:\/\/(?:127\.0\.0\.1|localhost):4001\/dev-photos\/Q\d+\.webp$/.test(url);
}

export interface CatalogPlace {
  id: string;
  name: string;
  slug: string;
  latitude: number;
  longitude: number;
  shortDescription: string | null;
  formattedAddress: string | null;
  primaryImageUrl: string | null;
  featured: boolean;
  country: { name: string; slug: string; isoCode: string };
  region: CatalogLabel;
  city: CatalogLabel;
  category: CatalogLabel;
  /** Transient reference returned by a configured live search provider. */
  providerReference?: ProviderPlaceReference & { sessionId: string };
  attribution?: string[];
}

export interface ProviderPlaceReference {
  provider: string;
  providerId: string;
  providerType: string;
}

export interface ProviderPlaceSuggestion {
  reference: ProviderPlaceReference;
  name: string;
  location: { latitude: number; longitude: number } | null;
  formattedAddress: string | null;
  locality?: string | null;
  region?: string | null;
  country?: string | null;
  countryCodeIso2?: string | null;
  categories: string[];
  attribution: string[];
}

export interface ProviderSearchResponse {
  items: ProviderPlaceSuggestion[];
  attribution: string[];
  provider: string;
}

export interface CatalogPlaceDetail extends CatalogPlace {
  description: string | null;
  tags?: string[];
  openingHours?: string | null;
  sourceUrl: string | null;
  navigationUrl: string;
}

export interface CatalogPhoto {
  id: string;
  publicUrl: string;
  sourceUrl: string;
  creator: string;
  licenseId: string;
  licenseUrl: string;
  attribution: string;
  primary: boolean;
}

export interface CatalogLabel {
  name: string;
  slug: string;
}

export interface CatalogCity extends CatalogLabel {
  description: string | null;
  coverImageUrl: string | null;
}

interface CatalogPage<T> {
  items: T[];
  nextOffset: number | null;
}

async function fetchCatalog<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`${API_URL}/places/catalog${path}`, {
    signal: signal ?? AbortSignal.timeout(4_000),
  });
  if (!response.ok) {
    throw new ApiError("Could not load the places catalog.", response.status);
  }
  return response.json() as Promise<T>;
}

export function listCatalogPlaces(
  filters: {
    q?: string;
    city?: string;
    destination?: string;
    category?: string;
    offset?: number;
    limit?: number;
    west?: number;
    south?: number;
    east?: number;
    north?: number;
    providerFallback?: boolean;
  },
  signal?: AbortSignal,
) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (key === "providerFallback") continue;
    if (value !== undefined && value !== "") params.set(key, String(value));
  }
  return (async () => {
    const local = await fetchCatalog<CatalogPage<CatalogPlace>>(`?${params}`, signal);
    const query = [filters.q?.trim(), filters.city?.trim(), filters.destination?.trim()]
      .filter((value, index, values): value is string => Boolean(value) && values.indexOf(value) === index)
      .join(" ");
    if (!filters.providerFallback || !query || local.items.length || (filters.offset ?? 0) > 0) return local;
    try {
      const { response, sessionId } = await searchProviderSuggestions(query, {
        latitude: undefined,
        longitude: undefined,
        maxResults: Math.min(filters.limit ?? 10, 10),
      }, signal);
      return {
        items: response.items
          .filter((place) => place.location !== null)
          .map((place) => providerSuggestionAsCatalogPlace(place, sessionId)),
        nextOffset: null,
      };
    } catch {
      // A provider outage or an unconfigured account leaves the first-party catalog usable.
      return local;
    }
  })();
}

export async function searchProviderSuggestions(
  query: string,
  options: { latitude?: number; longitude?: number; radiusMeters?: number; maxResults?: number } = {},
  signal?: AbortSignal,
): Promise<{ response: ProviderSearchResponse; sessionId: string }> {
  const sessionId = createSearchSessionId();
  const response = await authFetch<ProviderSearchResponse>("/places/catalog/provider/suggest", {
    method: "POST",
    cache: "no-store",
    signal,
    body: JSON.stringify({
      query: query.trim(),
      sessionId,
      maxResults: Math.min(options.maxResults ?? 10, 10),
      ...(options.latitude !== undefined && options.longitude !== undefined
        ? { latitude: options.latitude, longitude: options.longitude }
        : {}),
      ...(options.radiusMeters ? { radiusMeters: Math.round(options.radiusMeters) } : {}),
    }),
  });
  return { response, sessionId };
}

function providerSuggestionAsCatalogPlace(place: ProviderPlaceSuggestion, sessionId: string): CatalogPlace {
  const cityName = place.reference.providerType === "area"
    ? place.name
    : place.locality ?? place.formattedAddress ?? place.name;
  const categoryName = place.categories[0] ?? (place.reference.providerType === "area" ? "City" : "Place");
  const slug = (value: string) => value.normalize("NFKD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "place";
  return {
    id: `external:${place.reference.provider}:${place.reference.providerType}:${place.reference.providerId}`,
    name: place.name,
    slug: slug(place.name),
    latitude: place.location?.latitude ?? 0,
    longitude: place.location?.longitude ?? 0,
    shortDescription: null,
    formattedAddress: place.formattedAddress,
    primaryImageUrl: null,
    featured: false,
    country: { name: place.country ?? "", slug: slug(place.country ?? ""), isoCode: place.countryCodeIso2 ?? "" },
    region: { name: place.region ?? "", slug: slug(place.region ?? "") },
    city: { name: cityName, slug: slug(cityName) },
    category: { name: categoryName, slug: slug(categoryName) },
    providerReference: { ...place.reference, sessionId },
    attribution: place.attribution,
  };
}

function createSearchSessionId(): string {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  const bytes = new Uint8Array(16);
  globalThis.crypto?.getRandomValues?.(bytes);
  for (let index = 0; index < bytes.length; index += 1) {
    if (bytes[index] === 0) bytes[index] = Math.floor(Math.random() * 256);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function providerPlaceHref(place: CatalogPlace): string | undefined {
  const reference = place.providerReference;
  if (!reference) return undefined;
  const params = new URLSearchParams({
    provider: reference.provider,
    providerId: reference.providerId,
    providerType: reference.providerType,
    sessionId: reference.sessionId,
    name: place.name,
  });
  return `/places/provider?${params.toString()}`;
}

export function nearbyCatalogPlaces(latitude: number, longitude: number, signal?: AbortSignal) {
  const params = new URLSearchParams({
    lat: String(latitude), lng: String(longitude), radius: "25000", limit: "24",
  });
  return fetchCatalog<CatalogPage<CatalogPlace>>("/nearby?" + params, signal);
}

export function listCatalogLabels(
  kind: "cities" | "categories",
  signal?: AbortSignal,
) {
  return fetchCatalog<CatalogPage<CatalogLabel>>(`/${kind}?limit=100`, signal);
}

export function fetchCatalogPlace(id: string) {
  return fetchCatalog<CatalogPlaceDetail>(`/places/${encodeURIComponent(id)}`);
}

export function fetchCatalogPhotos(id: string) {
  return fetchCatalog<CatalogPhoto[]>(
    `/places/${encodeURIComponent(id)}/photos`,
  );
}

export function fetchCatalogCity(slug: string) {
  return fetchCatalog<CatalogCity>(`/cities/${encodeURIComponent(slug)}`);
}
export const catalogSections = {
  places: "Places",
  cities: "Cities",
  states: "States / Regions",
  countries: "Countries",
  categories: "Place categories",
  audit: "Catalog audit",
} as const;
