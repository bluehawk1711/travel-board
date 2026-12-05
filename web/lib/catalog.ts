import { API_URL, ApiError } from "./api";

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
    category?: string;
    offset?: number;
    limit?: number;
    west?: number;
    south?: number;
    east?: number;
    north?: number;
  },
  signal?: AbortSignal,
) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== "") params.set(key, String(value));
  }
  return fetchCatalog<CatalogPage<CatalogPlace>>(`?${params}`, signal);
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
