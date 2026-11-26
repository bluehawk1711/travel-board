import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';

const SEEN_KEY = 'tips.seen.v1';

/** The tips the app can show once. */
export type TipId =
  | 'board-first-day'
  | 'board-first-stop'
  | 'canvas-arrange'
  | 'trip-room';

export interface TipsState {
  /** Tips the user has already seen (or dismissed). */
  seen: TipId[];
  /** False until the persisted list has been read. */
  hydrated: boolean;
  hydrate: () => Promise<void>;
  markSeen: (id: TipId) => Promise<void>;
}

const isTipId = (value: string): value is TipId =>
  value === 'board-first-day' ||
  value === 'board-first-stop' ||
  value === 'canvas-arrange' ||
  value === 'trip-room';

/**
 * First-run tips (EDITOR_V2_PLAN.md Phase 5 — "first-run tips").
 *
 * A tip is shown once per install: the seen list lives in AsyncStorage, and
 * losing it only replays the tips — nothing here is a secret.
 */
export const useTipsStore = create<TipsState>((set, get) => ({
  seen: [],
  hydrated: false,

  hydrate: async () => {
    try {
      const raw = await AsyncStorage.getItem(SEEN_KEY);
      const parsed = raw ? (JSON.parse(raw) as unknown) : [];
      const seen = Array.isArray(parsed)
        ? parsed.filter((entry): entry is TipId => typeof entry === 'string' && isTipId(entry))
        : [];
      set({ seen, hydrated: true });
    } catch {
      // Fail open: a broken store must not hide the tips forever.
      set({ seen: [], hydrated: true });
    }
  },

  markSeen: async (id: TipId) => {
    if (get().seen.includes(id)) return;
    const seen = [...get().seen, id];
    set({ seen });
    try {
      await AsyncStorage.setItem(SEEN_KEY, JSON.stringify(seen));
    } catch {
      // Non-critical — the in-memory list still hides the tip this session.
    }
  },
}));
