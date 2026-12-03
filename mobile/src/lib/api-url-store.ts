import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { create } from 'zustand';

/**
 * Runtime override for the NestJS API base URL.
 *
 * The build-time value (`EXPO_PUBLIC_API_URL`) stays the default; the
 * Settings → Connection section can point the running app at another host
 * (local LAN backend, staging…) in both dev and release builds. The
 * override is persisted in AsyncStorage so it survives restarts.
 */

/** Compile-time default — what the app was built with. */
export const BUILD_DEFAULT_API_URL =
  normalizeApiUrl(process.env.EXPO_PUBLIC_API_URL ?? '') ??
  (Platform.OS === 'android' ? 'http://10.0.2.2:4000' : 'http://localhost:4000');

const OVERRIDE_KEY = 'settings.apiUrl';

/**
 * Normalizes user input: trim, drop trailing slashes.
 * Returns null for empty input (= use the build default) and for values
 * that are not absolute http(s) URLs.
 */
export function normalizeApiUrl(raw: string): string | null {
  const url = raw.trim().replace(/\/+$/, '');
  if (!url) return null;
  return /^https?:\/\/\S+$/i.test(url) ? url : null;
}

interface ApiUrlState {
  /** null → use `BUILD_DEFAULT_API_URL`. */
  override: string | null;
  hydrate: () => Promise<void>;
  /** Persist a new override; pass null to reset. Normalized value. */
  setUrl: (raw: string | null) => Promise<string | null>;
}

export const useApiUrlStore = create<ApiUrlState>((set) => ({
  override: null,
  hydrate: async () => {
    try {
      const stored = await AsyncStorage.getItem(OVERRIDE_KEY);
      set({ override: stored && stored.trim() ? stored : null });
    } catch {
      // Fail open to the build default.
      set({ override: null });
    }
  },
  setUrl: async (raw) => {
    const trimmed = raw?.trim() ?? '';
    // Empty input = explicit reset to the build default.
    if (!trimmed) {
      set({ override: null });
      try {
        await AsyncStorage.removeItem(OVERRIDE_KEY);
      } catch {
        // Best-effort persistence.
      }
      return null;
    }
    // Invalid URL → keep the current override untouched and report null.
    const next = normalizeApiUrl(trimmed);
    if (!next) return null;
    set({ override: next });
    try {
      await AsyncStorage.setItem(OVERRIDE_KEY, next);
    } catch {
      // Persistence is best-effort — the in-memory override still applies.
    }
    return next;
  },
}));

/**
 * Effective base URL. Read per request/call so a change in Settings applies
 * immediately without a restart.
 */
export function getApiUrl(): string {
  return useApiUrlStore.getState().override ?? BUILD_DEFAULT_API_URL;
}

/**
 * Resolves once the persisted override has loaded. API calls await this so
 * the first request after a cold start already uses the saved URL.
 */
export const apiUrlReady: Promise<void> = useApiUrlStore
  .getState()
  .hydrate();

/** Subscribe to the effective URL (re-renders components that build URLs). */
export function useApiUrl(): string {
  return useApiUrlStore((state) => state.override ?? BUILD_DEFAULT_API_URL);
}
