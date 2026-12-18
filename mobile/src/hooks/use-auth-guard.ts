import { usePathname, useRouter, useSegments, type Href } from 'expo-router';
import { useEffect, useRef } from 'react';

import { useAuthStore } from '@/lib/auth-store';
import { useOnboardingStore } from '@/lib/onboarding-store';

/**
 * Client-side route guard for the mobile app — the Expo equivalent of the
 * web's `proxy.ts`. Unauthenticated users are pushed to sign-in (or the
 * first-run onboarding flow) from any protected route; authenticated
 * users are kept out of the auth screens.
 *
 * Mount once, high in the tree (root layout).
 */
export function useAuthGuard(): void {
  const router = useRouter();
  const segments = useSegments();
  const pathname = usePathname();
  const pendingBoard = useRef<string | null>(null);
  const status = useAuthStore((state) => state.status);
  const user = useAuthStore((state) => state.user);
  const seenOnboarding = useOnboardingStore((state) => state.seen);

  useEffect(() => {
    // Wait for both the session and the persisted onboarding flag so a cold
    // start never flashes sign-in before the first-run flow.
    if (status === 'loading' || seenOnboarding === null) return;

    const inAuthGroup = segments[0] === '(auth)';
    const onUsernameScreen = inAuthGroup && (segments[1] as string | undefined) === 'username';

    if (status === 'unauthenticated' && !inAuthGroup) {
      pendingBoard.current = /^\/board\/([0-9a-f-]{36})$/i.exec(pathname)?.[1] ?? null;
      // First run from the app home → onboarding once; deep links and
      // returning users go straight to sign-in.
      const firstRun = !seenOnboarding && segments[0] === '(tabs)';
      router.replace(firstRun ? '/(auth)/onboarding' : '/(auth)/sign-in');
      return;
    }

    if (status === 'authenticated') {
      // New accounts (and unfinished registrations) finish setup on the
      // username screen before entering the app. Login goes straight in.
      if (!user?.username) {
        if (!onUsernameScreen) router.replace('/(auth)/username' as Href);
        return;
      }

      if (inAuthGroup) {
        const id = pendingBoard.current;
        pendingBoard.current = null;
        router.replace(id ? { pathname: '/board/[id]', params: { id } } : '/(tabs)');
      }
    }
  }, [router, segments, status, user?.username, seenOnboarding, pathname]);
}
