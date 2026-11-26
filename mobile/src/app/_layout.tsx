import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { ToastViewport } from '@/components/toast';
import { useAuthGuard } from '@/hooks/use-auth-guard';
import { usePushRegistration } from '@/hooks/use-push-registration';
import { useResolvedScheme, useTheme } from '@/hooks/use-theme';
import { useAuthStore } from '@/lib/auth-store';
import { installLogger } from '@/lib/logger';
import { useOnboardingStore } from '@/lib/onboarding-store';
import { useThemeStore } from '@/lib/theme-store';
import { useTipsStore } from '@/lib/tips-store';
import { queryClient } from '@/lib/query-client';
import {
  asyncStoragePersister,
  shouldDehydrateQuery,
} from '@/lib/query-persister';

// Persist + surface failed API requests and uncaught JS errors in both
// debug and release builds (Settings → Diagnostics → Logs).
installLogger();

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const colorScheme = useResolvedScheme();
  const theme = useTheme();
  const status = useAuthStore((state) => state.status);
  const hydrate = useAuthStore((state) => state.hydrate);
  const hydrateOnboarding = useOnboardingStore((state) => state.hydrate);
  const hydrateTheme = useThemeStore((state) => state.hydrate);
  const hydrateTips = useTipsStore((state) => state.hydrate);

  useEffect(() => {
    void hydrate();
    void hydrateOnboarding();
    void hydrateTheme();
    void hydrateTips();
  }, [hydrate, hydrateOnboarding, hydrateTheme, hydrateTips]);

  // Route guard: redirects between the auth and app groups based on session.
  useAuthGuard();
  // Best-effort Expo push-token registration once a session exists.
  usePushRegistration();

  return (
    // The persisted cache keeps the last board readable offline; Postgres is
    // still the source of truth and every write goes through the API.
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={{
        persister: asyncStoragePersister,
        maxAge: 24 * 60 * 60 * 1000,
        buster: 'v1',
        dehydrateOptions: {
          shouldDehydrateQuery,
        },
      }}
    >
      <GestureHandlerRootView style={styles.root}>
        <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
          <AnimatedSplashOverlay />
          {status === 'loading' ? (
            <View style={[styles.loading, { backgroundColor: theme.background }]}>
              <ActivityIndicator />
            </View>
          ) : null}
          <ToastViewport />
          <Stack screenOptions={{ headerShown: false }}>
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="(auth)" />
            <Stack.Screen name="board/[id]" />
            <Stack.Screen name="board/create" />
            <Stack.Screen name="board/edit" />
            <Stack.Screen name="board/[id]/map" />
            <Stack.Screen name="user/[id]" />
            {/* The trip room opens as a modal so the board stays mounted
                underneath — editing never loses your place. */}
            <Stack.Screen name="chat/[id]" options={{ presentation: 'modal' }} />
            <Stack.Screen name="notifications" />
          </Stack>
        </ThemeProvider>
      </GestureHandlerRootView>
    </PersistQueryClientProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  loading: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 999,
  },
});
