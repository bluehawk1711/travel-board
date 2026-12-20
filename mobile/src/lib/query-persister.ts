import AsyncStorage from '@react-native-async-storage/async-storage';
import type {
  PersistedClient,
  Persister,
} from '@tanstack/react-query-persist-client';

const CACHE_KEY = 'tb-query-cache:v2';

/**
 * Offline read-through cache for the mobile client (plan.md Phase 5,
 * EDITOR_V2_PLAN.md Phase 5).
 *
 * The cache is persisted to AsyncStorage so the last board (and the feeds
 * around it) still render when the network is gone — Postgres stays the source
 * of truth, the cache is only a copy that can always be thrown away.
 *
 * Auth and settings queries are excluded: they carry the session's personal
 * data and must always come from the API.
 */
export const asyncStoragePersister: Persister = {
  persistClient: async (client: PersistedClient) => {
    try {
      await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(client));
    } catch {
      // A full disk must never break the app — drop the cache silently.
    }
  },
  restoreClient: async () => {
    try {
      const raw = await AsyncStorage.getItem(CACHE_KEY);
      if (!raw) return undefined;
      return JSON.parse(raw) as PersistedClient;
    } catch {
      return undefined;
    }
  },
  removeClient: async () => {
    try {
      await AsyncStorage.removeItem(CACHE_KEY);
    } catch {
      // Ignore — the cache is disposable.
    }
  },
};

/** Keep session-scoped queries out of the persisted cache. */
export function shouldDehydrateQuery(query: {
  queryKey: readonly unknown[];
  state: { status: 'pending' | 'error' | 'success'; data?: unknown };
}): boolean {
  // Pending queries are restored as promises by React Query. If one rejects
  // after a cold start (for example, a board was deleted while the app was
  // closed), it becomes an unhandled hydration rejection in React Native.
  // Persist only settled results; auth-scoped keys stay out of the disk cache.
  if (query.state.status !== 'success') return false;
  if (containsProviderReference(query.state.data)) return false;
  const key = query.queryKey[0];
  if (key === 'catalog' && query.queryKey[1] === 'provider-detail') return false;
  return key !== 'me' && key !== 'settings';
}

function containsProviderReference(value: unknown, depth = 0): boolean {
  if (!value || typeof value !== 'object' || depth > 8) return false;
  if ('providerReference' in value) return true;
  if (Array.isArray(value)) return value.some((entry) => containsProviderReference(entry, depth + 1));
  return Object.values(value).some((entry) => containsProviderReference(entry, depth + 1));
}
