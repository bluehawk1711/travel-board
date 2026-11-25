import AsyncStorage from '@react-native-async-storage/async-storage';
import type {
  PersistedClient,
  Persister,
} from '@tanstack/react-query-persist-client';

const CACHE_KEY = 'tb-query-cache:v1';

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
}): boolean {
  const key = query.queryKey[0];
  return key !== 'me' && key !== 'settings';
}
