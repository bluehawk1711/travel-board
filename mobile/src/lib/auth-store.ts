import { create } from 'zustand';

import {
  ApiError,
  api,
  clearTokens,
  getAccessToken,
  saveTokens,
} from './api';
import { queryClient } from './query-client';
import { disconnectSocket } from './socket';
import type { AuthUser, TokensResponse } from './types';
import { queryKeys } from '@/lib/query-keys';

export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated';

/**
 * Warm the queries the home screen needs the moment a session is established.
 * We seed `me` straight from the login response (the user object is already
 * there — no round-trip) and prefetch the default feed + unread badge in the
 * background so the tabs render from cache instead of showing a spinner.
 */
async function prefetchHomeData(user: AuthUser): Promise<void> {
  queryClient.setQueryData(queryKeys.me(), { user });
  await Promise.allSettled([
    queryClient.prefetchQuery({
      queryKey: queryKeys.unreadNotifications(),
      queryFn: api.getUnreadNotificationCount,
    }),
    queryClient.prefetchQuery({
      queryKey: ['catalog', 'home-inspiration'],
      queryFn: ({ signal }) => api.getCatalogPlaces({ limit: 50 }, signal),
      staleTime: 60_000,
    }),
  ]);
}

interface AuthState {
  status: AuthStatus;
  user: AuthUser | null;
  hydrate: () => Promise<void>;
  setSession: (tokens: TokensResponse) => Promise<void>;
  setUser: (user: AuthUser) => void;
  signOut: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set) => ({
  status: 'loading',
  user: null,
  hydrate: async () => {
    const token = await getAccessToken();
    if (!token) {
      set({ status: 'unauthenticated', user: null });
      return;
    }

    try {
      const { user } = await api.me();
      set({ status: 'authenticated', user });
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        await clearTokens();
      }
      set({ status: 'unauthenticated', user: null });
    }
  },
  setSession: async (tokens) => {
    await saveTokens(tokens.accessToken, tokens.refreshToken);
    set({ status: 'authenticated', user: tokens.user });
    // Warm the critical home data immediately so the feed, greeting and
    // notification badge are already cached by the time the tabs mount.
    void prefetchHomeData(tokens.user);
  },
  setUser: (user) => set({ user }),
  signOut: async () => {
    try {
      await api.logout();
    } finally {
      await clearTokens();
      disconnectSocket();
      // Never leave one account's private board/chat cache visible to the next
      // account that signs in on this device.
      queryClient.clear();
      set({ status: 'unauthenticated', user: null });
    }
  },
}));
