import type { WikipediaPhoto } from "../wikipedia";
import type {
  NormalizedProviderPlace,
  PlacesProvider,
  ProviderSearchResult,
} from "./contracts";

/**
 * The slice of the free Wikipedia GeoSearch client the image filler needs.
 * Declaring it here keeps the filler testable without a live HTTP client.
 */
export interface WikipediaImageSource {
  photoForPlace(
    place: { name: string; latitude: number; longitude: number },
    radiusMeters?: number,
  ): Promise<WikipediaPhoto | null>;
}

export interface WikipediaImage {
  imageUrl: string;
  imageAttribution: string;
  imageSourceUrl: string;
}

interface FillOptions {
  /** Maximum lookups in flight at once. */
  concurrency?: number;
  /** Wall-clock budget for the whole fill; late results are simply dropped. */
  budgetMs?: number;
}

const DEFAULT_CONCURRENCY = 6;
const DEFAULT_BUDGET_MS = 3_000;

/**
 * Wikipedia is a free, cached-by-them CDN, so filling provider results costs
 * nothing per view. The budget keeps a slow Wikipedia from holding the feed
 * open: unresolved items keep their original (image-less) shape.
 */
export function withDeadline<T>(
  promise: Promise<T>,
  ms: number,
  fallback: T,
): Promise<T> {
  if (!Number.isFinite(ms) || ms <= 0) return Promise.resolve(fallback);
  return new Promise<T>((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    if (typeof timer.unref === "function") timer.unref();
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      () => {
        clearTimeout(timer);
        resolve(fallback);
      },
    );
  });
}

/** Only places we can geosearch — no provider photo, no URL, usable coordinates. */
export function needsWikipediaImage(
  item: Pick<NormalizedProviderPlace, "name" | "location" | "photoName" | "imageUrl">,
): boolean {
  if (item.photoName || item.imageUrl) return false;
  if (!item.location || !item.name.trim()) return false;
  const { latitude, longitude } = item.location;
  return (
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    Math.abs(latitude) <= 90 &&
    Math.abs(longitude) <= 180
  );
}

export function wikipediaImage(photo: WikipediaPhoto): WikipediaImage {
  return {
    imageUrl: photo.thumbnailUrl,
    imageAttribution: `Wikipedia · ${photo.title}`,
    imageSourceUrl: photo.pageUrl,
  };
}

/**
 * Fills `imageUrl` on provider results the provider had no photo for.
 * Never throws and never reorders: a Wikipedia outage leaves the feed intact.
 */
export async function fillProviderImages(
  items: readonly NormalizedProviderPlace[],
  wikipedia: WikipediaImageSource | undefined,
  options: FillOptions = {},
): Promise<NormalizedProviderPlace[]> {
  if (!wikipedia || items.length === 0) return [...items];
  const targets: number[] = [];
  items.forEach((item, index) => {
    if (needsWikipediaImage(item)) targets.push(index);
  });
  if (targets.length === 0) return [...items];

  const concurrency = Math.max(1, Math.floor(options.concurrency ?? DEFAULT_CONCURRENCY));
  const budgetMs = Math.max(0, options.budgetMs ?? DEFAULT_BUDGET_MS);
  const deadline = Date.now() + budgetMs;
  const resolved = new Map<number, WikipediaImage>();
  let cursor = 0;

  const worker = async (): Promise<void> => {
    while (cursor < targets.length) {
      const index = targets[cursor++];
      const remaining = deadline - Date.now();
      if (remaining <= 0) return;
      const item = items[index];
      const photo = await withDeadline(
        wikipedia.photoForPlace({
          name: item.name,
          latitude: item.location!.latitude,
          longitude: item.location!.longitude,
        }),
        remaining,
        null,
      );
      if (photo) resolved.set(index, wikipediaImage(photo));
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(concurrency, targets.length) }, () => worker()),
  );
  if (resolved.size === 0) return [...items];
  return items.map((item, index) => {
    const image = resolved.get(index);
    return image ? { ...item, ...image } : item;
  });
}

/**
 * Decorates a provider so every read it serves carries Wikipedia images for
 * the results it had no photo for. Google stays the primary source: the
 * filler only ever looks at items without `photoName`.
 *
 * This is not a provider cache — nothing from Google is stored, so the
 * deny-all policy in `cache-policy.ts` still holds.
 */
export function withWikipediaImages(
  provider: PlacesProvider,
  wikipedia: WikipediaImageSource | undefined,
): PlacesProvider {
  if (!wikipedia) return provider;
  const fill = (result: ProviderSearchResult): Promise<ProviderSearchResult> =>
    fillProviderImages(result.items, wikipedia).then((items) => ({
      ...result,
      items,
    }));

  const decorated: PlacesProvider = {
    id: provider.id,
    suggest: (query, sessionId, userId, options) =>
      provider.suggest(query, sessionId, userId, options).then(fill),
    discover: (query, sessionId, userId, options) =>
      provider.discover(query, sessionId, userId, options).then(fill),
    details: async (type, id, sessionId, userId) => {
      const place = await provider.details(type, id, sessionId, userId);
      const [filled] = await fillProviderImages([place], wikipedia);
      return filled ?? place;
    },
  };
  if (provider.nearby) {
    const nearby = provider.nearby.bind(provider);
    decorated.nearby = (types, sessionId, userId, options) =>
      nearby(types, sessionId, userId, options).then(fill);
  }
  if (provider.photo) {
    decorated.photo = provider.photo.bind(provider);
  }
  return decorated;
}
