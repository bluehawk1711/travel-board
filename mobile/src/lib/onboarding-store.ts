import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import {
  ONBOARDING_INTEREST_LABELS,
  ONBOARDING_PLAN_LABELS,
  type OnboardingInterest,
  type OnboardingPlan,
} from '@travel-board/shared';

const SEEN_KEY = 'onboarding.seen';
const PROFILE_KEY = 'onboarding.profile.v1';

function isPlan(value: unknown): value is OnboardingPlan {
  return typeof value === 'string' && value in ONBOARDING_PLAN_LABELS;
}

function isInterest(value: unknown): value is OnboardingInterest {
  return typeof value === 'string' && value in ONBOARDING_INTEREST_LABELS;
}

async function persistProfile(
  plan: OnboardingPlan | null,
  interests: OnboardingInterest[],
) {
  try {
    await AsyncStorage.setItem(PROFILE_KEY, JSON.stringify({ plan, interests }));
  } catch {
    // Signup can continue if local preference persistence is unavailable.
  }
}

export interface OnboardingState {
  /**
   * Whether the first-run onboarding flow has been completed. `null` until
   * the persisted flag has been read — the route guard waits for it so a
   * cold start never flashes sign-in before onboarding.
   */
  seen: boolean | null;
  plan: OnboardingPlan | null;
  interests: OnboardingInterest[];
  hydrate: () => Promise<void>;
  markSeen: () => Promise<void>;
  setPlan: (plan: OnboardingPlan | null) => Promise<void>;
  toggleInterest: (interest: OnboardingInterest) => Promise<void>;
  clearProfile: () => Promise<void>;
}

/**
 * First-run onboarding state. It contains no secrets, so AsyncStorage is
 * sufficient — losing it only replays onboarding and clears unsent choices.
 */
export const useOnboardingStore = create<OnboardingState>((set) => ({
  seen: null,
  plan: null,
  interests: [],

  hydrate: async () => {
    try {
      const [seenValue, profileValue] = await Promise.all([
        AsyncStorage.getItem(SEEN_KEY),
        AsyncStorage.getItem(PROFILE_KEY),
      ]);
      let plan: OnboardingPlan | null = null;
      let interests: OnboardingInterest[] = [];
      if (profileValue) {
        const profile: unknown = JSON.parse(profileValue);
        if (profile && typeof profile === 'object') {
          const candidate = profile as { plan?: unknown; interests?: unknown };
          plan = isPlan(candidate.plan) ? candidate.plan : null;
          interests = Array.isArray(candidate.interests)
            ? [...new Set(candidate.interests.filter(isInterest))].slice(0, 3)
            : [];
        }
      }
      set({ seen: seenValue === '1', plan, interests });
    } catch {
      // Fail open: if storage is unavailable, skip the intro rather than
      // trapping the user in it on every launch.
      set({ seen: true, plan: null, interests: [] });
    }
  },

  markSeen: async () => {
    set({ seen: true });
    try {
      await AsyncStorage.setItem(SEEN_KEY, '1');
    } catch {
      // Non-critical — the in-memory flag still routes this session.
    }
  },

  setPlan: async (plan) => {
    const interests = useOnboardingStore.getState().interests;
    set({ plan });
    await persistProfile(plan, interests);
  },

  toggleInterest: async (interest) => {
    const { plan, interests } = useOnboardingStore.getState();
    const nextInterests = interests.includes(interest)
      ? interests.filter((item) => item !== interest)
      : interests.length < 3
        ? [...interests, interest]
        : interests;
    set({ interests: nextInterests });
    await persistProfile(plan, nextInterests);
  },

  clearProfile: async () => {
    set({ plan: null, interests: [] });
    try {
      await AsyncStorage.removeItem(PROFILE_KEY);
    } catch {
      // A stale local preference can be overwritten on the next onboarding.
    }
  },
}));
