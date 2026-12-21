const WIKIPEDIA_ENDPOINT = "https://en.wikipedia.org/w/api.php";
const DEFAULT_RADIUS_METERS = 10_000;
const DEFAULT_TTL_MS = 24 * 60 * 60_000;
const FAILURE_TTL_MS = 10 * 60_000;
const DEFAULT_MAX_CACHE_ENTRIES = 500;
const MIN_TITLE_SIMILARITY = 0.55;

/**
 * Wikimedia asks for a contactable identifier on every request. An empty
 * user agent is rejected, so this is the floor for both the runtime fallback
 * and the import CLI — set `WIKIMEDIA_USER_AGENT` with a real contact address.
 */
const FALLBACK_USER_AGENT =
  "OutscoutPlacesCatalog/1.0 (https://outscout.app; wikipedia-photo-fallback)";

export function wikimediaUserAgent(): string {
  return (
    process.env.WIKIMEDIA_USER_AGENT?.trim() ||
    process.env.WIKIPEDIA_USER_AGENT?.trim() ||
    FALLBACK_USER_AGENT
  );
}

export interface WikipediaPhoto {
  pageId: number;
  title: string;
  pageUrl: string;
  thumbnailUrl: string;
  width: number;
  height: number;
  distanceMeters: number;
}

export interface WikipediaPlace {
  name: string;
  latitude: number;
  longitude: number;
}

export interface WikipediaGeoSearchOptions {
  fetcher?: typeof fetch;
  userAgent?: string;
  timeoutMs?: number;
  ttlMs?: number;
  now?: () => number;
  maxCacheEntries?: number;
}

interface WikipediaPage {
  pageid?: unknown;
  title?: unknown;
  coordinates?: unknown;
  thumbnail?: unknown;
}

interface WikipediaResponse {
  query?: { pages?: unknown };
  error?: unknown;
}

function normalizeTitle(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function meaningfulTokens(value: string): string[] {
  const ignored = new Set([
    "the",
    "of",
    "and",
    "a",
    "an",
    "in",
    "on",
    "at",
    "to",
    "for",
    "ka",
    "ki",
    "ke",
  ]);
  return normalizeTitle(value)
    .split(" ")
    .filter((token) => token.length > 1 && !ignored.has(token));
}

function diceCoefficient(left: string, right: string): number {
  const a = left.replace(/\s+/g, "");
  const b = right.replace(/\s+/g, "");
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return 0;
  const leftPairs = new Map<string, number>();
  for (let index = 0; index < a.length - 1; index++) {
    const pair = a.slice(index, index + 2);
    leftPairs.set(pair, (leftPairs.get(pair) ?? 0) + 1);
  }
  let overlap = 0;
  for (let index = 0; index < b.length - 1; index++) {
    const pair = b.slice(index, index + 2);
    const remaining = leftPairs.get(pair) ?? 0;
    if (remaining > 0) {
      overlap += 1;
      leftPairs.set(pair, remaining - 1);
    }
  }
  return (2 * overlap) / (a.length - 1 + (b.length - 1));
}

function titleSimilarity(placeName: string, pageTitle: string): number {
  const left = normalizeTitle(placeName);
  const right = normalizeTitle(pageTitle);
  if (!left || !right) return 0;
  if (left === right) return 1;
  if (left.length >= 4 && right.length >= 4 && (left.includes(right) || right.includes(left))) {
    return 0.95;
  }
  const leftTokens = meaningfulTokens(placeName);
  const rightTokens = meaningfulTokens(pageTitle);
  if (!leftTokens.length || !rightTokens.length) return 0;
  const shared = leftTokens.filter((token) => rightTokens.includes(token)).length;
  const union = new Set([...leftTokens, ...rightTokens]).size;
  const tokenScore = shared / union;
  const spellingScore = diceCoefficient(left, right);
  return Math.max(tokenScore, spellingScore);
}

function safeThumbnailUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    if (
      url.protocol !== "https:" ||
      (url.hostname !== "upload.wikimedia.org" &&
        !url.hostname.endsWith(".wikimedia.org") &&
        !url.hostname.endsWith(".wikipedia.org"))
    ) {
      return null;
    }
    return url.toString();
  } catch {
    return null;
  }
}

function readCoordinates(value: unknown): { latitude: number; longitude: number } | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const first = value[0];
  if (!first || typeof first !== "object") return null;
  const record = first as { lat?: unknown; lon?: unknown };
  if (typeof record.lat !== "number" || typeof record.lon !== "number") return null;
  if (
    !Number.isFinite(record.lat) ||
    !Number.isFinite(record.lon) ||
    record.lat < -90 ||
    record.lat > 90 ||
    record.lon < -180 ||
    record.lon > 180
  ) {
    return null;
  }
  return { latitude: record.lat, longitude: record.lon };
}

function readThumbnail(value: unknown): { url: string; width: number; height: number } | null {
  if (!value || typeof value !== "object") return null;
  const record = value as { source?: unknown; width?: unknown; height?: unknown };
  const url = safeThumbnailUrl(record.source);
  if (!url) return null;
  return {
    url,
    width:
      typeof record.width === "number" && Number.isFinite(record.width) && record.width > 0
        ? Math.round(record.width)
        : 800,
    height:
      typeof record.height === "number" && Number.isFinite(record.height) && record.height > 0
        ? Math.round(record.height)
        : 600,
  };
}

function haversineMeters(
  from: { latitude: number; longitude: number },
  to: { latitude: number; longitude: number },
): number {
  const toRadians = (value: number) => (value * Math.PI) / 180;
  const dLat = toRadians(to.latitude - from.latitude);
  const dLng = toRadians(to.longitude - from.longitude);
  const lat1 = toRadians(from.latitude);
  const lat2 = toRadians(to.latitude);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * 6_371_008.8 * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function pickWikipediaPhoto(
  place: WikipediaPlace,
  pages: unknown,
): WikipediaPhoto | null {
  const rows = Array.isArray(pages)
    ? pages
    : pages && typeof pages === "object"
      ? Object.values(pages as Record<string, unknown>)
      : [];
  let best: (WikipediaPhoto & { similarity: number }) | null = null;
  for (const raw of rows) {
    if (!raw || typeof raw !== "object") continue;
    const page = raw as WikipediaPage;
    if (
      typeof page.pageid !== "number" ||
      !Number.isInteger(page.pageid) ||
      typeof page.title !== "string" ||
      !page.title.trim()
    ) {
      continue;
    }
    const thumbnail = readThumbnail(page.thumbnail);
    const coordinates = readCoordinates(page.coordinates);
    if (!thumbnail || !coordinates) continue;
    const similarity = titleSimilarity(place.name, page.title);
    if (similarity < MIN_TITLE_SIMILARITY) continue;
    const distanceMeters = haversineMeters(
      { latitude: place.latitude, longitude: place.longitude },
      coordinates,
    );
    const candidate = {
      pageId: page.pageid,
      title: page.title.trim(),
      pageUrl: `https://en.wikipedia.org/?curid=${page.pageid}`,
      thumbnailUrl: thumbnail.url,
      width: thumbnail.width,
      height: thumbnail.height,
      distanceMeters,
      similarity,
    };
    if (
      !best ||
      candidate.similarity > best.similarity ||
      (candidate.similarity === best.similarity &&
        candidate.distanceMeters < best.distanceMeters)
    ) {
      best = candidate;
    }
  }
  if (!best) return null;
  const { similarity: _similarity, ...photo } = best;
  return photo;
}

/**
 * Free Wikipedia GeoSearch photo fallback for catalog places without photos.
 * All calls stay server-side, use one fixed English Wikipedia endpoint and
 * cache both hits and misses for bounded TTLs.
 */
export class WikipediaGeoSearch {
  private readonly fetcher: typeof fetch;
  private readonly userAgent: string;
  private readonly timeoutMs: number;
  private readonly ttlMs: number;
  private readonly now: () => number;
  private readonly maxCacheEntries: number;
  private readonly cache = new Map<
    string,
    { expiresAt: number; photo: WikipediaPhoto | null }
  >();
  private readonly pending = new Map<string, Promise<WikipediaPhoto | null>>();

  constructor(options: WikipediaGeoSearchOptions = {}) {
    this.fetcher = options.fetcher ?? fetch;
    this.userAgent = options.userAgent?.trim() || wikimediaUserAgent();
    this.timeoutMs = options.timeoutMs ?? 5_000;
    this.ttlMs = options.ttlMs ?? DEFAULT_TTL_MS;
    this.now = options.now ?? Date.now;
    this.maxCacheEntries = options.maxCacheEntries ?? DEFAULT_MAX_CACHE_ENTRIES;
  }

  async photoForPlace(
    place: WikipediaPlace,
    radiusMeters = DEFAULT_RADIUS_METERS,
  ): Promise<WikipediaPhoto | null> {
    if (
      !place.name.trim() ||
      !Number.isFinite(place.latitude) ||
      !Number.isFinite(place.longitude) ||
      place.latitude < -90 ||
      place.latitude > 90 ||
      place.longitude < -180 ||
      place.longitude > 180
    ) {
      return null;
    }
    const radius = Math.min(Math.max(Math.round(radiusMeters), 10), 10_000);
    const key = `${place.latitude.toFixed(4)}|${place.longitude.toFixed(4)}|${radius}`;
    const cached = this.cache.get(key);
    if (cached && cached.expiresAt > this.now()) return cached.photo;
    const inFlight = this.pending.get(key);
    if (inFlight) return inFlight;

    const request = this.fetchPhoto(place, radius, key);
    this.pending.set(key, request);
    try {
      return await request;
    } finally {
      this.pending.delete(key);
    }
  }

  private async fetchPhoto(
    place: WikipediaPlace,
    radiusMeters: number,
    key: string,
  ): Promise<WikipediaPhoto | null> {
    let photo: WikipediaPhoto | null = null;
    try {
      const url = new URL(WIKIPEDIA_ENDPOINT);
      url.searchParams.set("action", "query");
      url.searchParams.set("generator", "geosearch");
      url.searchParams.set("ggscoord", `${place.latitude}|${place.longitude}`);
      url.searchParams.set("ggsradius", String(radiusMeters));
      url.searchParams.set("ggslimit", "20");
      url.searchParams.set("prop", "coordinates|pageimages");
      url.searchParams.set("piprop", "thumbnail|name");
      url.searchParams.set("pithumbsize", "800");
      url.searchParams.set("pilimit", "20");
      url.searchParams.set("pilicense", "free");
      url.searchParams.set("format", "json");
      url.searchParams.set("formatversion", "2");

      const response = await this.fetcher(url, {
        headers: {
          accept: "application/json",
          "user-agent": this.userAgent,
        },
        redirect: "error",
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      if (!response.ok) {
        await response.body?.cancel().catch(() => undefined);
        return null;
      }
      const payload = (await response.json()) as WikipediaResponse;
      if (payload.error) return null;
      photo = pickWikipediaPhoto(place, payload.query?.pages);
    } catch {
      photo = null;
    }
    this.store(key, photo);
    return photo;
  }

  private store(key: string, photo: WikipediaPhoto | null): void {
    if (this.cache.size >= this.maxCacheEntries) {
      const oldest = this.cache.keys().next().value;
      if (oldest !== undefined) this.cache.delete(oldest);
    }
    this.cache.set(key, {
      photo,
      expiresAt: this.now() + (photo ? this.ttlMs : FAILURE_TTL_MS),
    });
  }
}
