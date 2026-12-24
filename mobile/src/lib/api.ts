import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import type {
  BoardDetail,
  BoardItem,
  BoardSection,
  BoardSectionFrame,
  CanvasNodePatch,
  ItemPatchPayload,
  ItemWritePayload,
} from './board-types';
import type {
  AuthSession,
  AuthUser,
  BoardCategory,
  ChatMessage,
  CatalogDestination,
  CatalogPhoto,
  CatalogPlace,
  CatalogPlaceDetails,
  BoardMember,
  BoardAnnouncement,
  BoardNote,
  BoardNoteVisibility,
  BoardChecklistGroup,
  BoardChecklistTask,
  ChecklistPriority,
  ChecklistVisibility,
  CommentItem,
  CommentListResult,
  ConversationSummary,
  ExploreResult,
  FeedSort,
  FollowListResult,
  FollowRequestUser,
  FollowUser,
  MyBoard,
  NotificationListResult,
  PlaceDetails,
  PlacePublicBoard,
  PlaceResult,
  PlaceReview,
  ProviderPlaceReference,
  PublicProfile,
  SavedPlace,
  SavedPlacesPage,
  ReactionGroup,
  ReactionSummary,
  ReactionTarget,
  SearchUser,
  TokensResponse,
  UserBoardsResult,
} from './types';
import { createCollaborationClient, createTravelWorkspaceClient, UI_MESSAGES, type BoardDrive, type BoardRole, type DiscoveryBanner, type DrivePlaces, type ExperienceAudience, type ExperienceFeedPage, type ExperiencePost, type NotificationPreferences, type OnboardingInterest, type OnboardingProfileInput, type PlaceForecast, type PlaceReviews, type ReportReason, type TravelMode, type TripCoverCredit, type UserSettings, type VisitPlacement } from '@travel-board/shared';
import { apiUrlReady, getApiUrl } from './api-url-store';
import { getSessionDeviceMeta } from './device-info';
import { logger } from './logger';
import { resolveDevelopmentPhoto } from './development-photo';
import { isUuid } from './uuid';

const ACCESS_TOKEN_KEY = 'auth.accessToken';
const REFRESH_TOKEN_KEY = 'auth.refreshToken';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export function asPlaceResult(place: CatalogPlace): PlaceResult {
  return {
    catalogPlace: place,
    placeId: place.id,
    name: place.name,
    formattedAddress: place.formattedAddress ?? place.city.name,
    location: place.coordinatesAvailable === false
      ? null
      : { lat: place.latitude, lng: place.longitude },
    types: [place.category.slug],
    rating: null,
    userRatingCount: null,
    photoName: null,
    providerReference: place.providerReference,
    attribution: place.attribution,
  };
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
  photoName?: string | null;
  photoNames?: string[];
  photoAttribution?: string | null;
  imageUrl?: string | null;
  imageAttribution?: string | null;
  imageSourceUrl?: string | null;
  primaryTypeDisplayName?: string | null;
  rating?: number | null;
  userRatingCount?: number | null;
  priceLevel?: string | null;
  websiteUri?: string | null;
  phone?: string | null;
  googleMapsUri?: string | null;
  editorialSummary?: string | null;
  openingHours?: string | null;
  openNow?: boolean | null;
  todayHours?: string | null;
  reviews?: PlaceReview[];
}

interface ProviderSearchResponse {
  items: ProviderPlaceSuggestion[];
  attribution: string[];
  provider: string;
  nextPageToken?: string | null;
}

function providerSessionId(): string {
  const bytes = new Uint8Array(16);
  const cryptoApi = globalThis.crypto;
  if (cryptoApi?.getRandomValues) cryptoApi.getRandomValues(bytes);
  else for (let index = 0; index < bytes.length; index += 1) bytes[index] = Math.floor(Math.random() * 256);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function placeSlug(value: string): string {
  return value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'place';
}

/** Source credit for a place card: "Google Maps · Wikipedia · <article>". */
export function placeCredit(place: CatalogPlace): string | undefined {
  const parts = [
    ...(place.attribution ?? []),
    ...(place.imageAttribution ? [place.imageAttribution] : []),
  ];
  return [...new Set(parts)].join(' · ') || undefined;
}

export function providerSuggestionAsCatalogPlace(
  place: ProviderPlaceSuggestion,
  sessionId: string,
): CatalogPlaceDetails {
  const cityName = place.reference.providerType === 'area'
    ? place.name
    : place.locality ?? place.formattedAddress ?? '';
  const categoryName = place.categories[0] ?? (place.reference.providerType === 'area' ? 'City' : 'Place');
  const country = place.country;
  const todayLine = place.todayHours
    ? [
        place.openNow == null ? null : place.openNow ? 'Open' : 'Closed',
        place.todayHours,
      ]
        .filter(Boolean)
        .join(' · ')
    : null;
  return {
    id: `external:${place.reference.provider}:${place.reference.providerType}:${place.reference.providerId}`,
    name: place.name,
    latitude: place.location?.latitude ?? 0,
    longitude: place.location?.longitude ?? 0,
    coordinatesAvailable: place.location !== null,
    shortDescription: place.editorialSummary ?? null,
    description: place.editorialSummary ?? null,
    navigationUrl: place.googleMapsUri ?? '',
    openingHours: todayLine ?? place.openingHours ?? null,
    formattedAddress: place.formattedAddress,
    primaryImageUrl: place.photoName
      ? providerPhotoUrl(place.photoName, 900)
      : place.imageUrl ?? null,
    city: { name: cityName || place.name, slug: placeSlug(cityName || place.name) },
    ...(place.region ? { region: { name: place.region, slug: placeSlug(place.region) } } : {}),
    ...(country ? { country: { name: country, slug: placeSlug(country), isoCode: place.countryCodeIso2 ?? '' } } : {}),
    category: { name: categoryName, slug: placeSlug(categoryName) },
    providerReference: { ...place.reference, sessionId },
    attribution: place.attribution,
    imageAttribution: place.imageAttribution ?? null,
    imageSourceUrl: place.imageSourceUrl ?? null,
    ...(place.primaryTypeDisplayName
      ? { primaryTypeDisplayName: place.primaryTypeDisplayName }
      : {}),
    ...(place.rating != null ? { rating: place.rating } : {}),
    ...(place.userRatingCount != null ? { userRatingCount: place.userRatingCount } : {}),
    ...(place.priceLevel ? { priceLevel: place.priceLevel } : {}),
    ...(place.websiteUri ? { websiteUri: place.websiteUri } : {}),
    ...(place.phone ? { phone: place.phone } : {}),
    ...(place.googleMapsUri ? { googleMapsUri: place.googleMapsUri } : {}),
    ...(place.openNow != null ? { openNow: place.openNow } : {}),
    ...(place.todayHours ? { todayHours: place.todayHours } : {}),
    ...(place.photoNames?.length ? { photoNames: place.photoNames } : {}),
    ...(place.photoAttribution ? { photoAttribution: place.photoAttribution } : {}),
    ...(place.reviews?.length ? { reviews: place.reviews } : {}),
  };
}

async function suggestProviderPlaces(
  query: string,
  options: { latitude?: number; longitude?: number; radiusMeters?: number; maxResults?: number },
  signal?: AbortSignal,
): Promise<{ response: ProviderSearchResponse; sessionId: string }> {
  const sessionId = providerSessionId();
  const response = await apiFetch<ProviderSearchResponse>('/places/catalog/provider/suggest', {
    method: 'POST',
    signal,
    body: JSON.stringify({
      query,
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

async function discoverProviderPlaces(
  query: string,
  options: { latitude?: number; longitude?: number; radiusMeters?: number; maxResults?: number; pageToken?: string } = {},
  signal?: AbortSignal,
): Promise<{ items: CatalogPlace[]; nextOffset: null; nextPageToken: string | null }> {
  const sessionId = providerSessionId();
  const response = await apiFetch<ProviderSearchResponse>('/places/catalog/provider/discover', {
    method: 'POST',
    signal,
    body: JSON.stringify({
      query,
      sessionId,
      maxResults: Math.min(options.maxResults ?? 20, 20),
      ...(options.pageToken ? { pageToken: options.pageToken } : {}),
      ...(options.latitude !== undefined && options.longitude !== undefined
        ? { latitude: options.latitude, longitude: options.longitude }
        : {}),
      ...(options.radiusMeters ? { radiusMeters: Math.round(options.radiusMeters) } : {}),
    }),
  });
  return {
    items: response.items.map((place) => providerSuggestionAsCatalogPlace(place, sessionId)),
    nextOffset: null,
    nextPageToken: response.nextPageToken ?? null,
  };
}

// expo-secure-store has no web support — fall back to in-memory on web.
const memoryTokens: Record<string, string | null> = {};

async function getItem(key: string): Promise<string | null> {
  if (Platform.OS === 'web') {
    return memoryTokens[key] ?? null;
  }
  return SecureStore.getItemAsync(key);
}

async function setItem(key: string, value: string): Promise<void> {
  if (Platform.OS === 'web') {
    memoryTokens[key] = value;
    return;
  }
  await SecureStore.setItemAsync(key, value);
}

async function removeItem(key: string): Promise<void> {
  if (Platform.OS === 'web') {
    delete memoryTokens[key];
    return;
  }
  await SecureStore.deleteItemAsync(key);
}

export async function getAccessToken(): Promise<string | null> {
  return getItem(ACCESS_TOKEN_KEY);
}

export async function getRefreshToken(): Promise<string | null> {
  return getItem(REFRESH_TOKEN_KEY);
}

export async function saveTokens(
  accessToken: string,
  refreshToken: string,
): Promise<void> {
  await setItem(ACCESS_TOKEN_KEY, accessToken);
  await setItem(REFRESH_TOKEN_KEY, refreshToken);
}

export async function clearTokens(): Promise<void> {
  await removeItem(ACCESS_TOKEN_KEY);
  await removeItem(REFRESH_TOKEN_KEY);
}

let refreshPromise: Promise<string | null> | null = null;

/**
 * Attempt to refresh the access token using the stored refresh token.
 * Deduplicates concurrent calls — all callers share the same promise.
 * Returns the new access token on success, or null on failure (caller
 * should redirect to login).
 */
export async function refreshAccessToken(): Promise<string | null> {
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    await apiUrlReady;
    const refreshToken = await getRefreshToken();
    if (!refreshToken) return null;

    try {
      const res = await fetch(`${getApiUrl()}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'ngrok-skip-browser-warning': '1' },
        body: JSON.stringify({ refreshToken }),
      });
      if (!res.ok) {
        const message = `POST /auth/refresh -> HTTP ${res.status} - session refresh rejected`;
        if (res.status === 401 || res.status === 403) logger.warn('api', message);
        else logger.error('api', message);
        if (res.status === 401 || res.status === 403) {
          await clearTokens();
          return null;
        }
        throw new ApiError(UI_MESSAGES.COMMON.API_UNAVAILABLE, res.status);
      }
      const data = (await res.json()) as {
        accessToken: string;
        refreshToken: string;
      };
      await saveTokens(data.accessToken, data.refreshToken);
      return data.accessToken;
    } catch (err) {
      logger.error('api', 'POST /auth/refresh - network or parse failure', err);
      throw err;
    }
  })();

  try {
    return await refreshPromise;
  } finally {
    refreshPromise = null;
  }
}

async function apiFetch<T>(
  path: string,
  init: RequestInit & { quietErrors?: boolean } = {},
): Promise<T> {
  const conversationId = /^\/chat\/conversations\/([^/?]+)/.exec(path)?.[1];
  if (conversationId && !isUuid(conversationId)) {
    throw new ApiError(UI_MESSAGES.CHAT.UNAVAILABLE, 400);
  }

  const { quietErrors = false, ...requestInit } = init;
  // First call after a cold start may race the persisted URL override load.
  await apiUrlReady;
  const token = await getAccessToken();
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'ngrok-skip-browser-warning': '1',
    ...(requestInit.headers as Record<string, string> | undefined),
  };
  if (requestInit.body && typeof requestInit.body === 'string') {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const origin = getApiUrl();
  const url = `${origin}${path}`;
  const method = requestInit.method ?? 'GET';

  let response: Response;
  try {
    response = await fetch(url, { ...requestInit, headers });

    // Local API and ngrok can briefly return gateway errors while services
    // finish starting or reconnect. Retry safe reads only; never replay writes.
    if ((method === 'GET' || method === 'HEAD') && [502, 503, 504].includes(response.status)) {
      for (const delay of [450, 1_000]) {
        if (requestInit.signal?.aborted) break;
        await new Promise((resolve) => setTimeout(resolve, delay));
        if (requestInit.signal?.aborted) break;
        response = await fetch(url, { ...requestInit, headers });
        if (![502, 503, 504].includes(response.status)) break;
      }
    }

    // If 401 and we have a refresh token, try refreshing and retry once.
    if (response.status === 401 && token) {
      const newToken = await refreshAccessToken();
      if (newToken) {
        headers.Authorization = `Bearer ${newToken}`;
        response = await fetch(url, { ...requestInit, headers });
      }
    }
  } catch (err) {
    if (!quietErrors) logger.error('api', `${method} ${path} - network failure (${url})`, err);
    throw err;
  }

  if (!response.ok) {
    const tunnelOffline = new URL(origin).hostname.includes('.ngrok') && response.status >= 400 &&
      !response.headers.get('content-type')?.includes('application/json');
    const message = tunnelOffline ? UI_MESSAGES.COMMON.API_TUNNEL_OFFLINE : await extractErrorMessage(response);
    if (!quietErrors) {
      const logMessage = `${method} ${path} -> HTTP ${response.status} - ${message} (${url})`;
      if (response.status === 401 || response.status === 403) logger.warn('api', logMessage);
      else logger.error('api', logMessage);
    }
    throw new ApiError(message, response.status);
  }
  if (response.status === 204) return undefined as T;
  return JSON.parse(await response.text(), (key, value: unknown) => {
    if (typeof value !== 'string' || !['primaryImageUrl', 'imageUrl', 'coverImageUrl', 'publicUrl'].includes(key)) return value;
    return resolveDevelopmentPhoto(value, origin);
  }) as T;
}

async function extractErrorMessage(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as {
      message?: string | string[];
    };
    if (Array.isArray(body.message)) {
      return body.message.join(', ');
    }
    if (typeof body.message === 'string') {
      return body.message;
    }
  } catch {
    // non-JSON error body — fall through
  }
  return `Request failed (${response.status})`;
}

function absoluteAssetUrl(url: string) {
  return url.startsWith('/') ? `${getApiUrl()}${url}` : url;
}

function normalizeExperience(post: ExperiencePost): ExperiencePost {
  return {
    ...post,
    highlights: post.highlights ?? [],
    media: post.media.map((item) => ({ ...item, url: absoluteAssetUrl(item.url) })),
  };
}

async function uploadWithProgress<T>(
  path: string,
  file: { uri: string; name: string; type: string },
  onProgress?: (percent: number) => void,
): Promise<T> {
  await apiUrlReady;
  const run = (token: string | null) =>
    new Promise<T>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      const form = new FormData();
      form.append('file', file as unknown as Blob);
      xhr.open('POST', `${getApiUrl()}${path}`);
      xhr.setRequestHeader('Accept', 'application/json');
      xhr.setRequestHeader('ngrok-skip-browser-warning', '1');
      if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && event.total > 0) {
          onProgress?.(Math.round((event.loaded / event.total) * 100));
        }
      };
      xhr.onerror = () => reject(new ApiError(UI_MESSAGES.COMMON.API_UNAVAILABLE, 0));
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            resolve(JSON.parse(xhr.responseText) as T);
          } catch {
            reject(new ApiError(UI_MESSAGES.COMMON.API_UNAVAILABLE, xhr.status));
          }
          return;
        }
        let message = `Request failed (${xhr.status})`;
        try {
          const body = JSON.parse(xhr.responseText) as { message?: string | string[] };
          message = Array.isArray(body.message)
            ? body.message.join(', ')
            : body.message ?? message;
        } catch {
          // keep generic message
        }
        reject(new ApiError(message, xhr.status));
      };
      xhr.send(form);
    });
  let token = await getAccessToken();
  try {
    return await run(token);
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      token = await refreshAccessToken();
      if (token) return run(token);
    }
    throw error;
  }
}

// ── Auth ────────────────────────────────────────────────────

export const workspaceApi = createTravelWorkspaceClient(apiFetch);
export const collaborationApi = createCollaborationClient<ChatMessage>(apiFetch);

export const api = {
  register(
    email: string,
    password: string,
    onboarding?: OnboardingProfileInput,
  ): Promise<TokensResponse> {
    return apiFetch<TokensResponse>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        email,
        password,
        ...onboarding,
        ...getSessionDeviceMeta(),
      }),
    });
  },

  login(email: string, password: string): Promise<TokensResponse> {
    return apiFetch<TokensResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password, ...getSessionDeviceMeta() }),
    });
  },

  me(): Promise<{ user: AuthUser }> {
    return apiFetch<{ user: AuthUser }>('/auth/me');
  },

  getSessions(): Promise<{ sessions: AuthSession[] }> {
    return apiFetch<{ sessions: AuthSession[] }>('/auth/sessions');
  },

  revokeSession(id: string): Promise<{ revoked: boolean }> {
    return apiFetch<{ revoked: boolean }>(`/auth/sessions/${id}`, {
      method: 'DELETE',
    });
  },

  deleteMyAccount(email: string, password?: string): Promise<{ deleted: boolean }> {
    return apiFetch('/users/me/delete-account', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
  },

  forgotPassword(email: string): Promise<{ success: boolean }> {
    return apiFetch<{ success: boolean }>('/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  },

  resetPassword(
    token: string,
    password: string,
  ): Promise<TokensResponse> {
    return apiFetch<TokensResponse>('/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ token, password }),
    });
  },

  googleMobile(
    idToken: string,
    onboarding?: OnboardingProfileInput,
  ): Promise<TokensResponse> {
    return apiFetch<TokensResponse>('/auth/google/mobile', {
      method: 'POST',
      body: JSON.stringify({ idToken, ...onboarding, ...getSessionDeviceMeta() }),
    });
  },

  async logout(): Promise<{ success: true }> {
    return apiFetch<{ success: true }>('/auth/logout', {
      method: 'POST',
      body: JSON.stringify({ refreshToken: await getRefreshToken() }),
    });
  },

  // ── Explore ────────────────────────────────────────────────

  getExplore(
    sort: FeedSort,
    limit: number,
    offset: number,
    q?: string,
    category?: string,
  ): Promise<ExploreResult> {
    let url = `/explore?sort=${sort}&limit=${limit}&offset=${offset}`;
    if (q) {
      url += `&q=${encodeURIComponent(q)}`;
    }
    if (category) {
      url += `&category=${encodeURIComponent(category)}`;
    }
    return apiFetch<ExploreResult>(url);
  },

  /** Active board/trip themes for pickers, badges and discovery filters. */
  getBoardCategories(signal?: AbortSignal): Promise<BoardCategory[]> {
    return apiFetch<BoardCategory[]>('/board-categories', { signal });
  },

  getFollowingFeed(limit: number, offset: number): Promise<ExploreResult> {
    return apiFetch<ExploreResult>(
      `/explore/following?limit=${limit}&offset=${offset}`,
    );
  },

  getDiscoveryBanners(signal?: AbortSignal) {
    return apiFetch<DiscoveryBanner[]>('/explore/banners', { signal });
  },

  getCatalogPlaces(filters: {
    q?: string; city?: string; destination?: string; limit?: number; offset?: number; lat?: number; lng?: number; radius?: number; providerFallback?: boolean;
  }, signal?: AbortSignal) {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(filters)) {
      if (key === 'providerFallback') continue;
      if (value !== undefined && value !== '') params.set(key, String(value));
    }
    const path = filters.lat != null && filters.lng != null ? '/nearby' : '';
    return (async () => {
      const local = await apiFetch<{ items: CatalogPlace[]; nextOffset: number | null }>(
        `/places/catalog${path}?${params}`,
        { signal },
      );
      const providerQuery = [filters.q?.trim(), filters.destination?.trim()]
        .filter((value, index, values): value is string => Boolean(value) && values.indexOf(value) === index)
        .join(' ');
      // Every user-entered text query can fall back to the configured Places
      // provider. Browsing without a query remains catalog-only, and callers
      // can explicitly opt out when they need strictly local results.
      const shouldUseProvider = filters.providerFallback ?? Boolean(providerQuery);
      if (!shouldUseProvider || !providerQuery || local.items.length || filters.offset) return local;
      const discovered = await discoverProviderPlaces(providerQuery, {
        latitude: filters.lat,
        longitude: filters.lng,
        radiusMeters: filters.radius,
        maxResults: Math.min(filters.limit ?? 20, 20),
      }, signal);
      return { items: discovered.items, nextOffset: null };
    })();
  },

  getCatalogDestinations(offset: number, signal?: AbortSignal) {
    return apiFetch<{ items: CatalogDestination[]; nextOffset: number | null }>(
      `/places/catalog/cities?offset=${offset}&limit=25`,
      { signal },
    );
  },

  getCatalogDestination(slug: string, signal?: AbortSignal) {
    return apiFetch<CatalogDestination>(`/places/catalog/cities/${encodeURIComponent(slug)}`, { signal });
  },

  searchProviderPlaces(
    query: string,
    options: { latitude?: number; longitude?: number; radiusMeters?: number; maxResults?: number } = {},
    signal?: AbortSignal,
  ) {
    return suggestProviderPlaces(query, options, signal);
  },

  discoverCatalogPlaces(
    query: string,
    options: { latitude?: number; longitude?: number; radiusMeters?: number; maxResults?: number; pageToken?: string } = {},
    signal?: AbortSignal,
  ) {
    return discoverProviderPlaces(query, options, signal);
  },

  getProviderPlaceDetails(
    reference: ProviderPlaceReference,
    sessionId: string,
    signal?: AbortSignal,
  ) {
    return apiFetch<ProviderPlaceSuggestion>('/places/catalog/provider/details', {
      method: 'POST',
      signal,
      body: JSON.stringify({ reference, sessionId }),
    });
  },

  getSavedPlaces(offset = 0, limit = 24, signal?: AbortSignal) {
    return apiFetch<SavedPlacesPage>(
      `/places/saved?offset=${offset}&limit=${limit}`,
      { signal },
    );
  },

  getSavedPlaceIds(signal?: AbortSignal) {
    return apiFetch<{ placeIds: string[] }>('/places/saved/ids', { signal });
  },

  savePlace(placeId: string) {
    return apiFetch<{ saved: boolean; place: SavedPlace }>(
      `/places/saved/${encodeURIComponent(placeId)}`,
      { method: 'PUT' },
    );
  },

  removeSavedPlace(placeId: string) {
    return apiFetch<{ saved: boolean }>(
      `/places/saved/${encodeURIComponent(placeId)}`,
      { method: 'DELETE' },
    );
  },

  getCatalogPlace(id: string, signal?: AbortSignal) {
    return apiFetch<CatalogPlaceDetails>(`/places/catalog/places/${encodeURIComponent(id)}`, { signal });
  },

  getPlaceReviews(id: string, signal?: AbortSignal) {
    return apiFetch<PlaceReviews>(`/places/catalog/places/${encodeURIComponent(id)}/reviews`, { signal });
  },

  getPlacePublicBoards(id: string, signal?: AbortSignal) {
    return apiFetch<{ items: PlacePublicBoard[] }>(
      `/places/catalog/places/${encodeURIComponent(id)}/boards`,
      { signal },
    );
  },

  updatePlaceReview(id: string, rating: number, body: string) {
    return apiFetch<void>(`/places/catalog/places/${encodeURIComponent(id)}/reviews/me`, { method: 'PUT', body: JSON.stringify({ rating, body }) });
  },

  removePlaceReview(id: string) {
    return apiFetch<void>(`/places/catalog/places/${encodeURIComponent(id)}/reviews/me`, { method: 'DELETE' });
  },

  getPlaceWeather(id: string, date: string, signal?: AbortSignal) {
    return apiFetch<{ forecast: PlaceForecast | null }>(`/places/catalog/places/${encodeURIComponent(id)}/weather?date=${encodeURIComponent(date)}`, { signal });
  },

  getCatalogPhotos(id: string, signal?: AbortSignal) {
    return apiFetch<CatalogPhoto[]>(`/places/catalog/places/${encodeURIComponent(id)}/photos`, { signal });
  },

  async searchPlaces(
    q: string,
    lat?: number,
    lng?: number,
    radius?: number,
  ): Promise<PlaceResult[]> {
    q = q.trim();
    const catalog = await api.getCatalogPlaces({ q, lat, lng, radius, limit: 20, providerFallback: true });
    return catalog.items.map(asPlaceResult);
  },

  /** Aggregated place card — one cached call behind GET /places/details. */
  getPlaceDetails(placeId: string): Promise<PlaceDetails> {
    return apiFetch<PlaceDetails>(
      `/places/details?placeId=${encodeURIComponent(placeId)}`,
    );
  },

  // ── Boards ─────────────────────────────────────────────────

  getMyBoards(): Promise<MyBoard[]> {
    return apiFetch<MyBoard[]>('/boards/mine');
  },

  getSavedBoards(): Promise<MyBoard[]> {
    return apiFetch<MyBoard[]>('/boards/saved');
  },

  getBoardOverview(id: string) {
    return apiFetch<import('@travel-board/shared').BoardOverview>(`/boards/${encodeURIComponent(id)}/overview`);
  },

  getBoard(id: string): Promise<BoardDetail> {
    return apiFetch<BoardDetail>(`/boards/${id}`);
  },

  getBoardDrive(id: string, dayId: string, signal?: AbortSignal, mode: TravelMode = 'driving') {
    return apiFetch<BoardDrive>(`/boards/${id}/sections/${dayId}/drive?mode=${mode}`, { signal });
  },

  getDrivePlaces(id: string, dayId: string, radiusKm: number, q: string, signal?: AbortSignal) {
    const params = new URLSearchParams({ radiusKm: String(radiusKm) });
    if (q) params.set('q', q);
    return apiFetch<DrivePlaces>(`/boards/${id}/sections/${dayId}/drive/places?${params}`, { signal });
  },

  listComments(
    boardId: string,
    limit = 50,
    offset = 0,
  ): Promise<CommentListResult> {
    return apiFetch<CommentListResult>(
      `/boards/${boardId}/comments?limit=${limit}&offset=${offset}`,
    );
  },

  addComment(boardId: string, body: string): Promise<CommentItem> {
    return apiFetch<CommentItem>(`/boards/${boardId}/comments`, {
      method: 'POST',
      body: JSON.stringify({ body }),
    });
  },

  deleteComment(
    boardId: string,
    commentId: string,
  ): Promise<{ deleted: boolean }> {
    return apiFetch<{ deleted: boolean }>(
      `/boards/${boardId}/comments/${commentId}`,
      { method: 'DELETE' },
    );
  },

  createBoard(payload: {
    title: string;
    experienceType?: 'TRIP' | 'HANGOUT' | 'DATE' | 'HIKING' | 'NIGHT_OUT' | 'CUSTOM';
    activityPreferences?: string[];
    dayCount?: number;
    currency?: string;
    reminderDays?: number | null;
    memberIds?: string[];
    coverCredit?: TripCoverCredit | null;
    destination?: string;
    description?: string;
    visibility?: 'PUBLIC' | 'PRIVATE';
    boardType?: 'ITINERARY' | 'FREEFORM';
    categoryId?: string | null;
    startDate?: string | null;
    endDate?: string | null;
    startTime?: string | null;
    endTime?: string | null;
    coverImageUrl?: string;
  }): Promise<BoardDetail> {
    return apiFetch<BoardDetail>('/boards', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateBoard(
    id: string,
    payload: {
      dayCount?: number;
      currency?: string;
      reminderDays?: number | null;
      coverCredit?: TripCoverCredit | null;
      title?: string;
      destination?: string;
      description?: string;
      coverImageUrl?: string;
      visibility?: 'PUBLIC' | 'PRIVATE';
      boardType?: 'ITINERARY' | 'FREEFORM';
      experienceType?: 'TRIP' | 'HANGOUT' | 'DATE' | 'HIKING' | 'NIGHT_OUT' | 'CUSTOM';
      activityPreferences?: string[];
      categoryId?: string | null;
      startDate?: string | null;
      endDate?: string | null;
      startTime?: string | null;
      endTime?: string | null;
      archived?: boolean;
    },
  ): Promise<MyBoard> {
    return apiFetch<MyBoard>(`/boards/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  deleteBoard(id: string): Promise<{ deleted: boolean }> {
    return apiFetch<{ deleted: boolean }>(`/boards/${id}`, {
      method: 'DELETE',
    });
  },

  /**
   * Duplicate a public board into my boards (starts private) — mirrors the
   * web "Copy board" action. Returns the fresh board for navigation.
   */
  copyBoard(id: string): Promise<BoardDetail> {
    return apiFetch<BoardDetail>(`/boards/${id}/copy`, { method: 'POST' });
  },

  // ── Board sections & items ─────────────────────────────────

  /** Returns the created section row (the API does not wrap it). */
  createSection(
    boardId: string,
    title: string,
    position?: number,
    color?: string,
  ): Promise<BoardSection> {
    return apiFetch(`/boards/${boardId}/sections`, {
      method: 'POST',
      body: JSON.stringify({ title, position, color }),
    });
  },

  updateSection(
    boardId: string,
    sectionId: string,
    payload: {
      title?: string;
      position?: number;
      color?: string;
      notes?: string | null;
      accommodation?: string | null;
      canvasX?: number;
      canvasY?: number;
      canvasW?: number;
      canvasH?: number;
    },
  ): Promise<BoardSection> {
    return apiFetch(`/boards/sections/${sectionId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  /**
   * Duplicates a day with all of its stops (EDITOR_V2_PLAN.md Phase 4.2).
   * The copy is inserted right after the source.
   */
  duplicateSection(
    boardId: string,
    sectionId: string,
  ): Promise<BoardSection & { itemCount: number }> {
    return apiFetch(`/boards/${boardId}/sections/${sectionId}/duplicate`, {
      method: 'POST',
    });
  },

  /**
   * Copies a day with all of its stops into another board (the source board
   * keeps the day). The caller must be able to edit the destination board.
   */
  copySectionToBoard(
    boardId: string,
    sectionId: string,
    targetBoardId: string,
    title?: string,
  ): Promise<BoardSection & { itemCount: number }> {
    return apiFetch(`/boards/${boardId}/sections/${sectionId}/copy-to-board`, {
      method: 'POST',
      body: JSON.stringify({ boardId: targetBoardId, title }),
    });
  },

  deleteSection(boardId: string, sectionId: string): Promise<{ deleted: boolean }> {
    return apiFetch(`/boards/sections/${sectionId}`, {
      method: 'DELETE',
    });
  },

  reorderSections(
    boardId: string,
    orderedSectionIds: string[],
  ): Promise<{ reordered: boolean }> {
    return apiFetch(`/boards/${boardId}/sections/reorder`, {
      method: 'PATCH',
      body: JSON.stringify({ orderedSectionIds }),
    });
  },

  createItem(
    boardId: string,
    sectionId: string | null,
    payload: ItemWritePayload,
  ): Promise<BoardItem> {
    return apiFetch(`/boards/${boardId}/items`, {
      method: 'POST',
      body: JSON.stringify({ ...payload, sectionId }),
    });
  },

  updateItem(
    boardId: string,
    sectionId: string,
    itemId: string,
    payload: ItemPatchPayload,
  ): Promise<BoardItem> {
    return apiFetch(`/boards/items/${itemId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  /**
   * Move a stop to another day (or another slot inside its own day). The route
   * addresses the item directly; the API derives the board from the row.
   */
  moveItem(
    _boardId: string,
    itemId: string,
    sectionId: string | VisitPlacement,
    position?: number,
  ): Promise<BoardItem> {
    return apiFetch(`/boards/items/${itemId}/move`, {
      method: 'PATCH',
      body: JSON.stringify(typeof sectionId === 'string' ? { sectionId, position } : sectionId),
    });
  },

  /**
   * Bulk move/copy of stops — "move 5 stops to Day 3" in one request, one
   * transaction and one broadcast (EDITOR_V2_PLAN.md Phase 4.4).
   */
  reportBoard(boardId: string, reason: ReportReason, details: string): Promise<{ message: string }> {
    return apiFetch('/board-reports', {
      method: 'POST',
      body: JSON.stringify({ boardId, reason, details }),
    });
  },

  blockUser(userId: string): Promise<{ blocked: boolean }> {
    return apiFetch(`/users/me/blocks/${userId}`, { method: 'POST' });
  },

  unblockUser(userId: string): Promise<{ blocked: boolean }> {
    return apiFetch(`/users/me/blocks/${userId}`, { method: 'DELETE' });
  },

  reportUser(userId: string, reason: ReportReason, details: string): Promise<{ message: string }> {
    return apiFetch(`/users/${userId}/reports`, {
      method: 'POST',
      body: JSON.stringify({ reason, details }),
    });
  },

  bulkDeleteItems(boardId: string, itemIds: string[]): Promise<{ deletedIds: string[] }> {
    return apiFetch(`/boards/${boardId}/items/bulk-delete`, {
      method: 'PATCH',
      body: JSON.stringify({ itemIds }),
    });
  },

  batchMoveItems(
    boardId: string,
    payload: {
      moves?: { itemId: string; sectionId: string; position?: number }[];
      copies?: { itemId: string; sectionId: string; position?: number }[];
    },
  ): Promise<{ moved: string[]; copied: string[] }> {
    return apiFetch(`/boards/${boardId}/items/batch`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  /**
   * Save a stop into one of my boards (features.md §4 — "Save an individual
   * item into one of my boards"). The original board keeps the stop.
   */
  saveItemToBoard(
    itemId: string,
    boardId: string,
    sectionId?: string,
  ): Promise<BoardItem> {
    return apiFetch(`/boards/items/${itemId}/save-to-board`, {
      method: 'POST',
      body: JSON.stringify({ boardId, sectionId }),
    });
  },

  deleteItem(
    boardId: string,
    sectionId: string,
    itemId: string,
  ): Promise<{ deleted: boolean }> {
    return apiFetch(`/boards/items/${itemId}`, { method: 'DELETE' });
  },

  /**
   * Batch canvas geometry for one gesture (server coalesces the broadcast).
   * Returns the updated rows so the caller can reconcile its optimistic patch.
   */
  updateCanvasNodes(
    boardId: string,
    nodes: CanvasNodePatch[],
  ): Promise<{ items: BoardItem[] }> {
    return apiFetch(`/boards/${boardId}/canvas/nodes`, {
      method: 'PATCH',
      body: JSON.stringify({ nodes }),
    });
  },

  /** Day-frame geometry on the canvas — board-scoped so a section id can't cross boards. */
  updateSectionFrame(
    boardId: string,
    sectionId: string,
    frame: BoardSectionFrame,
  ): Promise<BoardSection> {
    return apiFetch(`/boards/${boardId}/sections/${sectionId}/frame`, {
      method: 'PATCH',
      body: JSON.stringify(frame),
    });
  },

  reorderItems(
    boardId: string,
    sectionId: string,
    orderedItemIds: string[],
  ): Promise<{ reordered: boolean }> {
    return apiFetch(`/boards/${boardId}/items/reorder`, {
      method: 'PATCH',
      body: JSON.stringify({ sectionId, orderedItemIds }),
    });
  },

  // ── Likes & saves ──────────────────────────────────────────

  toggleBoardLike(
    id: string,
  ): Promise<{ liked: boolean; likeCount: number }> {
    return apiFetch(`/boards/${id}/like`, { method: 'POST' });
  },

  toggleBoardSave(
    id: string,
  ): Promise<{ saved: boolean; saveCount: number }> {
    return apiFetch(`/boards/${id}/save`, { method: 'POST' });
  },

  // ── Board members ──────────────────────────────────────────

  getBoardMembers(boardId: string): Promise<BoardMember[]> {
    return apiFetch(`/boards/${boardId}/members`);
  },

  addBoardMember(
    boardId: string,
    email: string,
    role: 'EDITOR' | 'VIEWER' = 'VIEWER',
  ): Promise<{ member: BoardMember }> {
    return apiFetch(`/boards/${boardId}/members`, {
      method: 'POST',
      body: JSON.stringify({ email, role }),
    });
  },

  updateBoardMemberRole(
    boardId: string,
    userId: string,
    role: BoardRole,
  ): Promise<{ updated: boolean }> {
    return apiFetch(`/boards/${boardId}/members/${userId}`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    });
  },

  updateBoardMemberPermissions(
    boardId: string,
    userId: string,
    editBoardContent: boolean | null,
  ): Promise<{ permissions: import('@travel-board/shared').BoardMemberPermissions }> {
    return apiFetch(`/boards/${boardId}/members/${userId}/permissions`, {
      method: 'PATCH',
      body: JSON.stringify({ editBoardContent }),
    });
  },

  removeBoardMember(
    boardId: string,
    userId: string,
  ): Promise<{ removed: boolean }> {
    return apiFetch(`/boards/${boardId}/members/${userId}`, {
      method: 'DELETE',
    });
  },

  getBoardAnnouncements(boardId: string): Promise<BoardAnnouncement[]> {
    return apiFetch(`/boards/${boardId}/announcements`);
  },

  createBoardAnnouncement(
    boardId: string,
    payload: { title: string; content: string; notifyMembers: boolean },
  ): Promise<BoardAnnouncement> {
    return apiFetch(`/boards/${boardId}/announcements`, {
      method: 'POST', body: JSON.stringify(payload),
    });
  },

  updateBoardAnnouncement(
    boardId: string,
    announcementId: string,
    payload: { title?: string; content?: string; pinned?: boolean },
  ): Promise<BoardAnnouncement> {
    return apiFetch(`/boards/${boardId}/announcements/${announcementId}`, {
      method: 'PATCH', body: JSON.stringify(payload),
    });
  },

  deleteBoardAnnouncement(boardId: string, announcementId: string): Promise<{ deleted: boolean }> {
    return apiFetch(`/boards/${boardId}/announcements/${announcementId}`, { method: 'DELETE' });
  },

  markBoardAnnouncementRead(boardId: string, announcementId: string): Promise<{ readAt: string | null }> {
    return apiFetch(`/boards/${boardId}/announcements/${announcementId}/read`, { method: 'POST' });
  },

  getBoardNotes(boardId: string): Promise<BoardNote[]> {
    return apiFetch(`/boards/${boardId}/notes`);
  },

  createBoardNote(
    boardId: string,
    note: {
      title: string;
      content: string;
      visibility: BoardNoteVisibility;
      relatedItemId?: string | null;
      sectionId?: string | null;
    },
  ): Promise<BoardNote> {
    return apiFetch(`/boards/${boardId}/notes`, { method: 'POST', body: JSON.stringify(note) });
  },

  updateBoardNote(
    boardId: string,
    noteId: string,
    changes: Partial<Pick<BoardNote, 'title' | 'content' | 'relatedItemId' | 'sectionId'>>,
  ): Promise<BoardNote> {
    return apiFetch(`/boards/${boardId}/notes/${noteId}`, { method: 'PATCH', body: JSON.stringify(changes) });
  },

  deleteBoardNote(boardId: string, noteId: string): Promise<{ deleted: boolean }> {
    return apiFetch(`/boards/${boardId}/notes/${noteId}`, { method: 'DELETE' });
  },

  // ── Board checklists ───────────────────────────────────────────────

  getBoardChecklists(boardId: string): Promise<BoardChecklistGroup[]> {
    return apiFetch(`/boards/${boardId}/checklists`);
  },

  applyChecklistTemplate(boardId: string, groupKeys?: string[]): Promise<BoardChecklistGroup[]> {
    return apiFetch<BoardChecklistGroup[]>(`/boards/${boardId}/checklists/template`, {
      method: 'POST',
      body: JSON.stringify(groupKeys ? { groupKeys } : {}),
    });
  },

  createChecklistGroup(
    boardId: string,
    title: string,
    visibility: ChecklistVisibility,
  ): Promise<BoardChecklistGroup> {
    return apiFetch(`/boards/${boardId}/checklists/groups`, {
      method: 'POST',
      body: JSON.stringify({ title, visibility }),
    });
  },

  updateChecklistGroup(
    boardId: string,
    groupId: string,
    title: string,
  ): Promise<BoardChecklistGroup> {
    return apiFetch(`/boards/${boardId}/checklists/groups/${groupId}`, {
      method: 'PATCH',
      body: JSON.stringify({ title }),
    });
  },

  deleteChecklistGroup(boardId: string, groupId: string): Promise<{ deleted: boolean }> {
    return apiFetch(`/boards/${boardId}/checklists/groups/${groupId}`, { method: 'DELETE' });
  },

  reorderChecklistGroups(boardId: string, orderedGroupIds: string[]): Promise<BoardChecklistGroup[]> {
    return apiFetch(`/boards/${boardId}/checklists/groups/reorder`, {
      method: 'PATCH',
      body: JSON.stringify({ orderedGroupIds }),
    });
  },

  createChecklistTask(
    boardId: string,
    groupId: string,
    task: {
      title: string;
      description?: string | null;
      assignedTo?: string | null;
      dueAt?: string | null;
      priority?: ChecklistPriority;
    },
  ): Promise<BoardChecklistTask> {
    return apiFetch(`/boards/${boardId}/checklists/groups/${groupId}/tasks`, {
      method: 'POST',
      body: JSON.stringify(task),
    });
  },

  updateChecklistTask(
    boardId: string,
    taskId: string,
    changes: Partial<Pick<BoardChecklistTask, 'title' | 'description' | 'assignedTo' | 'dueAt' | 'priority' | 'completed'>>,
  ): Promise<BoardChecklistTask> {
    return apiFetch(`/boards/${boardId}/checklists/tasks/${taskId}`, {
      method: 'PATCH',
      body: JSON.stringify(changes),
    });
  },

  deleteChecklistTask(boardId: string, taskId: string): Promise<{ deleted: boolean }> {
    return apiFetch(`/boards/${boardId}/checklists/tasks/${taskId}`, { method: 'DELETE' });
  },

  reorderChecklistTasks(
    boardId: string,
    groupId: string,
    orderedTaskIds: string[],
  ): Promise<BoardChecklistGroup[]> {
    return apiFetch(`/boards/${boardId}/checklists/groups/${groupId}/tasks/reorder`, {
      method: 'PATCH',
      body: JSON.stringify({ orderedTaskIds }),
    });
  },

  // ── Users & profiles ───────────────────────────────────────

  searchUsers(q: string): Promise<{ users: SearchUser[] }> {
    return apiFetch(`/users/search?q=${encodeURIComponent(q)}`);
  },

  getProfile(id: string): Promise<PublicProfile> {
    return apiFetch(`/users/${id}`);
  },

  getUserBoards(
    id: string,
    limit: number,
    offset: number,
  ): Promise<UserBoardsResult> {
    return apiFetch(
      `/users/${id}/boards?limit=${limit}&offset=${offset}`,
    );
  },

  updateMyProfile(payload: {
    name?: string;
    bio?: string;
    homeBase?: string | null;
    onboardingInterests?: OnboardingInterest[];
    avatarUrl?: string;
    bannerUrl?: string;
    privateProfile?: boolean;
  }): Promise<{ user: AuthUser }> {
    return apiFetch('/users/me', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  toggleFollowUser(
    userId: string,
    following: boolean,
  ): Promise<{ following: boolean; requested: boolean; followerCount: number }> {
    return apiFetch(`/users/${userId}/follow`, {
      method: following ? 'DELETE' : 'POST',
    });
  },

  getUserFollowers(
    userId: string,
  ): Promise<FollowListResult<FollowUser>> {
    return apiFetch(`/users/${userId}/followers`);
  },

  getUserFollowing(
    userId: string,
  ): Promise<FollowListResult<FollowUser>> {
    return apiFetch(`/users/${userId}/following`);
  },

  removeFollower(userId: string): Promise<{ removed: boolean; followerCount: number }> {
    return apiFetch(`/users/me/followers/${userId}`, { method: 'DELETE' });
  },

  getMyFollowRequests(): Promise<FollowListResult<FollowRequestUser>> {
    return apiFetch('/users/me/follow-requests');
  },

  respondToFollowRequest(
    requesterId: string,
    accept: boolean,
  ): Promise<{ accepted?: boolean; rejected?: boolean; followerCount?: number }> {
    return apiFetch(
      `/users/me/follow-requests/${requesterId}${accept ? '/accept' : ''}`,
      { method: accept ? 'POST' : 'DELETE' },
    );
  },

  // ── Uploads ────────────────────────────────────────────────

  async uploadImage(file: { uri: string; name: string; type: string }): Promise<{ url: string }> {
    const formData = new FormData();
    formData.append('file', file as unknown as Blob);
    // The shared transport preserves multipart boundaries and refreshes auth.
    const data = await apiFetch<{ url: string }>('/uploads/image', { method: 'POST', body: formData });
    // The API returns root-relative URLs (/uploads/<file>) — make them
    // absolute so <Image>/avatars/covers resolve against the backend host.
    return {
      url: data.url.startsWith('/') ? `${getApiUrl()}${data.url}` : data.url,
    };
  },

  // ── Settings (backend/src/users, `user_settings` table) ─────

  getSettings(): Promise<UserSettings> {
    return apiFetch<UserSettings>('/users/me/settings');
  },

  updateSettings(
    patch: Partial<
      Omit<UserSettings, 'notificationPreferences'>
    > & { notificationPreferences?: Partial<NotificationPreferences> },
  ): Promise<UserSettings> {
    return apiFetch<UserSettings>('/users/me/settings', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },

  // ── Chat ───────────────────────────────────────────────────

  getConversations(): Promise<ConversationSummary[]> {
    return apiFetch<ConversationSummary[]>('/chat/conversations');
  },

  markConversationRead(conversationId: string, lastMessageId: number) {
    return apiFetch<{ ok: boolean }>(
      `/chat/conversations/${conversationId}/read`,
      {
        method: 'POST',
        body: JSON.stringify({ lastMessageId }),
      },
    );
  },

  getConversation(conversationId: string) {
    return apiFetch<{
      id: string;
      type: 'DIRECT' | 'GROUP' | 'BOARD';
      name: string | null;
      boardId: string | null;
      createdBy: string | null;
      members: { userId: string; name: string; avatarUrl: string | null }[];
    }>(`/chat/conversations/${conversationId}`);
  },

  getMessages(conversationId: string, cursor?: number) {
    let url = `/chat/conversations/${conversationId}/messages`;
    if (cursor != null) {
      url += `?cursor=${cursor}`;
    }
    return apiFetch<{
      items: ChatMessage[];
      nextCursor: number | null;
    }>(url);
  },

  sendMessage(conversationId: string, body: string, clientId?: string) {
    return apiFetch<ChatMessage>(`/chat/conversations/${conversationId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ body, clientId }),
    });
  },

  getBoardConversation(boardId: string) {
    return apiFetch<{
      id: string;
      type: string;
      name: string | null;
      members: { userId: string; name: string; avatarUrl: string | null }[];
    }>(`/chat/boards/${boardId}`);
  },

  createDirectConversation(userId: string) {
    return apiFetch<{
      id: string;
      type: string;
      name: string | null;
      members: { userId: string; user: { id: string; name: string; avatarUrl: string | null } }[];
    }>('/chat/conversations', {
      method: 'POST',
      body: JSON.stringify({ type: 'DIRECT', userId }),
    });
  },

  createGroupConversation(name: string, memberIds: string[]) {
    return apiFetch<{ id: string }>('/chat/conversations', {
      method: 'POST',
      body: JSON.stringify({ type: 'GROUP', name, memberIds }),
    });
  },

  getPresence(userIds: string[]): Promise<Record<string, boolean>> {
    return apiFetch<Record<string, boolean>>(
      `/chat/presence?userIds=${encodeURIComponent(userIds.join(','))}`,
    );
  },

  // ── Reactions ──────────────────────────────────────────────

  /** Batch summaries for up to 50 targets of one type. */
  getReactions(
    targetType: ReactionTarget,
    targetIds: string[],
  ): Promise<{ reactions: Record<string, ReactionSummary> }> {
    return apiFetch<{ reactions: Record<string, ReactionSummary> }>(
      `/reactions?targetType=${targetType}&targetIds=${encodeURIComponent(targetIds.join(','))}`,
    );
  },

  /** Who reacted to one target, grouped by emoji ("who reacted" sheet). */
  getReactionReactors(
    targetType: ReactionTarget,
    targetId: string,
  ): Promise<{ groups: ReactionGroup[] }> {
    const query = `targetType=${targetType}&targetId=${encodeURIComponent(targetId)}`;
    return apiFetch(`/reactions/reactors?${query}`);
  },

  /** Toggle one emoji for the signed-in user and get fresh counts back. */
  toggleReaction(
    targetType: ReactionTarget,
    targetId: string,
    emoji: string,
  ): Promise<ReactionSummary> {
    return apiFetch<ReactionSummary>('/reactions', {
      method: 'POST',
      body: JSON.stringify({ targetType, targetId, emoji }),
    });
  },

  // ── Experiences ────────────────────────────────────────────

  async getExperiences(options: {
    cursor?: string | null;
    limit?: number;
    authorId?: string;
  } = {}, signal?: AbortSignal): Promise<ExperienceFeedPage> {
    const params = new URLSearchParams();
    if (options.cursor) params.set('cursor', options.cursor);
    if (options.limit) params.set('limit', String(options.limit));
    if (options.authorId) params.set('authorId', options.authorId);
    const page = await apiFetch<ExperienceFeedPage>(
      `/experiences?${params.toString()}`,
      { signal, quietErrors: true },
    );
    return { ...page, items: page.items.map(normalizeExperience) };
  },

  async getExperience(id: string, signal?: AbortSignal): Promise<ExperiencePost> {
    return normalizeExperience(await apiFetch<ExperiencePost>(`/experiences/${id}`, { signal }));
  },

  async createExperience(payload: {
    placeId: string;
    caption: string;
    highlights?: string[];
    audience: ExperienceAudience;
    mediaIds: string[];
    idempotencyKey: string;
  }): Promise<ExperiencePost> {
    return normalizeExperience(
      await apiFetch<ExperiencePost>('/experiences', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    );
  },

  async updateExperience(
    id: string,
    patch: { caption?: string; highlights?: string[]; audience?: ExperienceAudience },
  ): Promise<ExperiencePost> {
    return normalizeExperience(
      await apiFetch<ExperiencePost>(`/experiences/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      }),
    );
  },

  deleteExperience(id: string): Promise<{ deleted: boolean }> {
    return apiFetch(`/experiences/${id}`, { method: 'DELETE' });
  },

  uploadExperienceMedia(
    file: { uri: string; name: string; type: string },
    onProgress?: (percent: number) => void,
  ): Promise<{ id: string; url: string; mimeType: string; sizeBytes: number }> {
    return uploadWithProgress<{ id: string; url: string; mimeType: string; sizeBytes: number }>('/experiences/media', file, onProgress).then((result) => ({
      ...result,
      url: absoluteAssetUrl(result.url),
    }));
  },

  // ── Notifications ──────────────────────────────────────────

  getNotifications(limit: number, offset: number): Promise<NotificationListResult> {
    return apiFetch<NotificationListResult>(
      `/notifications?limit=${limit}&offset=${offset}`,
    );
  },

  getUnreadNotificationCount(): Promise<{ unreadCount: number }> {
    return apiFetch<{ unreadCount: number }>('/notifications/unread-count');
  },

  markNotificationsRead(ids: string[]): Promise<{ updated: number }> {
    return apiFetch<{ updated: number }>('/notifications/read', {
      method: 'PATCH',
      body: JSON.stringify({ ids }),
    });
  },

  markAllNotificationsRead(): Promise<{ updated: number }> {
    return apiFetch<{ updated: number }>('/notifications/read-all', {
      method: 'PATCH',
    });
  },

  // ── Push ───────────────────────────────────────────────────

  registerPushToken(payload: {
    token: string;
    platform?: 'EXPO' | 'FCM' | 'WEB_PUSH';
  }): Promise<{ registered: boolean }> {
    return apiFetch<{ registered: boolean }>('/push/tokens', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  unregisterPushToken(token: string): Promise<{ unregistered: boolean }> {
    return apiFetch<{ unregistered: boolean }>('/push/tokens', {
      method: 'DELETE',
      body: JSON.stringify({ token }),
    });
  },
};

/**
 * URL for a server-streamed place photo — the Google key stays server-side.
 * Every surface that renders a place image goes through this one helper.
 */
export function placePhotoUrl(photoName: string, width = 900): string {
  return `${getApiUrl()}/places/photo?name=${encodeURIComponent(photoName)}&w=${width}`;
}

/** URL for a Google Places (New) photo returned by the provider route. */
export function providerPhotoUrl(photoName: string, width = 900): string {
  return `${getApiUrl()}/places/catalog/provider-photo?name=${encodeURIComponent(photoName)}&w=${width}`;
}
