import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import {
  useFonts,
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold,
} from '@expo-google-fonts/plus-jakarta-sans';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { Uniwind } from 'uniwind';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { ToastViewport } from '@/components/toast';
import { HeroOverlay } from '@/components/ui/hero-overlay';
import { LoadingSection } from '@/components/ui/loading-section';
import { Spacing } from '@/constants/theme';
import { useAuthGuard } from '@/hooks/use-auth-guard';
import { usePushRegistration } from '@/hooks/use-push-registration';
import { useResolvedScheme, useTheme } from '@/hooks/use-theme';
import { useAuthStore } from '@/lib/auth-store';
import { useDeviceLocationStore } from '@/lib/device-location';
import { installLogger } from '@/lib/logger';
import { useMotionPreferenceStore } from '@/lib/motion-preference';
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

export { ErrorBoundary } from 'expo-router';

export const unstable_settings = { initialRouteName: '(tabs)' };

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    PlusJakartaSans_400Regular, PlusJakartaSans_500Medium, PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold, PlusJakartaSans_800ExtraBold,
  });
  const colorScheme = useResolvedScheme();
  const themeMode = useThemeStore((state) => state.mode);
  const theme = useTheme();
  const navigation = colorScheme === 'dark' ? DarkTheme : DefaultTheme;
  const status = useAuthStore((state) => state.status);
  const hydrate = useAuthStore((state) => state.hydrate);
  const hydrateOnboarding = useOnboardingStore((state) => state.hydrate);
  const hydrateTheme = useThemeStore((state) => state.hydrate);
  const hydrateMotion = useMotionPreferenceStore((state) => state.hydrate);
  const hydrateTips = useTipsStore((state) => state.hydrate);
  const hydrateLocation = useDeviceLocationStore((state) => state.hydrate);

  useEffect(() => {
    void hydrate();
    void hydrateOnboarding();
    void hydrateTheme();
    void hydrateMotion();
    void hydrateTips();
    void hydrateLocation();
  }, [hydrate, hydrateOnboarding, hydrateTheme, hydrateMotion, hydrateTips, hydrateLocation]);

  useEffect(() => {
    Uniwind.setTheme(themeMode === 'SYSTEM' ? 'system' : colorScheme);
  }, [colorScheme, themeMode]);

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
        // Drop the v1 snapshot, which may contain dehydrated pending requests.
        buster: 'v2',
        dehydrateOptions: {
          shouldDehydrateQuery,
        },
      }}
    >
      <GestureHandlerRootView style={styles.root}>
        <ThemeProvider value={{ ...navigation, colors: {
          ...navigation.colors,
          background: theme.background,
          card: theme.surfaceCard,
          text: theme.text,
          border: theme.borderSubtle,
          primary: theme.primary,
          notification: theme.danger,
        } }}>
          <AnimatedSplashOverlay ready={fontsLoaded || Boolean(fontError)} />
          <StatusBar style={colorScheme === 'dark' ? 'light' : 'dark'} />
          {status === 'loading' ? (
            <View style={[styles.loading, { backgroundColor: theme.background }]}>
              <LoadingSection for="session" />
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
            <Stack.Screen name="board/[id]/journal" />
            <Stack.Screen name="user/[id]" />
            <Stack.Screen
              name="settings"
              options={{ presentation: 'card', animation: 'slide_from_right' }}
            />
            <Stack.Screen
              name="logs"
              options={{ presentation: 'card', animation: 'slide_from_right' }}
            />
            {/* Full-height chat keeps the composer inside the keyboard-resized
                screen. Back navigation preserves the board underneath. */}
            <Stack.Screen name="chat/[id]" options={{ presentation: 'card', animation: 'slide_from_right' }} />
            <Stack.Screen name="chat/[id]/details" options={{ presentation: 'card', animation: 'slide_from_right' }} />
            <Stack.Screen name="notifications" />
            <Stack.Screen name="experience/new" options={{ presentation: 'card', animation: 'slide_from_bottom' }} />
            <Stack.Screen name="experiences/index" options={{ presentation: 'card', animation: 'slide_from_right' }} />
            <Stack.Screen name="experiences/[id]" options={{ presentation: 'card', animation: 'slide_from_right' }} />
          </Stack>
          <HeroOverlay />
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
    padding: Spacing.four,
  },
});
