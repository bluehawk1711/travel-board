import { usePathname, useRouter, useSegments } from 'expo-router';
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

    if (status === 'unauthenticated' && !inAuthGroup) {
      pendingBoard.current = /^\/board\/([0-9a-f-]{36})$/i.exec(pathname)?.[1] ?? null;
      // First run from the app home → onboarding once; deep links and
      // returning users go straight to sign-in.
      const firstRun = !seenOnboarding && segments[0] === '(tabs)';
      router.replace(firstRun ? '/(auth)/onboarding' : '/(auth)/sign-in');
      return;
    }

    if (status === 'authenticated' && inAuthGroup) {
      const id = pendingBoard.current;
      pendingBoard.current = null;
      router.replace(id ? { pathname: '/board/[id]', params: { id } } : '/(tabs)');
    }
  }, [router, segments, status, seenOnboarding, pathname]);
}
