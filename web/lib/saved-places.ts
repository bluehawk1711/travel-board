import { authFetch } from "./api";

export interface SavedPlaceSnapshot {
  name: string;
  slug: string;
  latitude: number;
  longitude: number;
  shortDescription: string | null;
  formattedAddress: string | null;
  primaryImageUrl: string | null;
  city: { name: string; slug: string };
  region: { name: string; slug: string };
  country: { name: string; slug: string; isoCode: string };
  category: { name: string; slug: string };
}

export interface SavedPlace {
  placeId: string;
  snapshot: SavedPlaceSnapshot;
  savedAt: string;
}

export interface SavedPlacesPage {
  items: SavedPlace[];
  nextOffset: number | null;
}

/** The viewer's private place bookmarks — never anonymous data. */
export function fetchSavedPlaces(offset = 0, limit = 24) {
  return authFetch<SavedPlacesPage>(
    `/places/saved?offset=${offset}&limit=${limit}`,
  );
}

export function fetchSavedPlaceIds() {
  return authFetch<{ placeIds: string[] }>("/places/saved/ids");
}

export function savePlace(placeId: string) {
  return authFetch<{ saved: boolean }>(`/places/saved/${placeId}`, {
    method: "PUT",
  });
}

export function unsavePlace(placeId: string) {
  return authFetch<{ saved: boolean }>(`/places/saved/${placeId}`, {
    method: "DELETE",
  });
}
