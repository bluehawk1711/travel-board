import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';

const KEY = 'preferences.reduceMotion';

interface MotionPreferenceState {
  /** In-app Appearance switch; combined with the OS reduce-motion setting. */
  reduceMotion: boolean;
  hydrate: () => Promise<void>;
  setReduceMotion: (value: boolean) => Promise<void>;
}

export const useMotionPreferenceStore = create<MotionPreferenceState>((set) => ({
  reduceMotion: false,

  hydrate: async () => {
    try {
      const stored = await AsyncStorage.getItem(KEY);
      if (stored === 'true' || stored === 'false') {
        set({ reduceMotion: stored === 'true' });
      }
    } catch {
      // Fail open: missing storage leaves motion enabled.
    }
  },

  setReduceMotion: async (value) => {
    set({ reduceMotion: value });
    try {
      await AsyncStorage.setItem(KEY, String(value));
    } catch {
      // Keep the in-memory preference for this session.
    }
  },
}));
