import * as Google from 'expo-auth-session/providers/google';
import * as WebBrowser from 'expo-web-browser';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet } from 'react-native';

import { AuthError } from '@/components/auth-shell';
import { GoogleGlyph } from '@/components/google-glyph';
import { ThemedText } from '@/components/themed-text';
import { TouchTarget } from '@/constants/theme';
import { api, ApiError } from '@/lib/api';
import { track } from '@/lib/analytics';
import { useAuthStore } from '@/lib/auth-store';
import { queryClient } from '@/lib/query-client';
import { UI_MESSAGES, type OnboardingProfileInput } from '@travel-board/shared';

WebBrowser.maybeCompleteAuthSession();

/** Browser-based Google OAuth for Expo Web only. Native builds use the OS account picker. */
const DEMO_CLIENT_SUFFIX = '.apps.googleusercontent.com';
const GOOGLE_WEB_CLIENT_ID =
  process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ||
  `demo-web-client-id${DEMO_CLIENT_SUFFIX}`;

export function GoogleButton({
  style,
  onboardingProfile,
  onAccountCreated,
}: {
  style?: object;
  onboardingProfile?: OnboardingProfileInput;
  onAccountCreated?: () => Promise<void>;
} = {}) {
  const router = useRouter();
  const setSession = useAuthStore((state) => state.setSession);
  const [error, setError] = useState<string | null>(null);
  const [request, response, promptAsync] = Google.useIdTokenAuthRequest({
    webClientId: GOOGLE_WEB_CLIENT_ID,
  }, { scheme: 'travelboard' });

  useEffect(() => {
    const idToken = response?.type === 'success' ? response.params.id_token : null;
    if (!idToken) return;

    let active = true;
    void api
      .googleMobile(idToken, onboardingProfile)
      .then(async (tokens) => {
        if (!active) return;
        await onAccountCreated?.();
        queryClient.clear();
        await setSession(tokens);
        router.replace('/(tabs)');
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof ApiError ? err.message : UI_MESSAGES.AUTH.GOOGLE_FAILED,
        );
      });

    return () => {
      active = false;
    };
  }, [response, router, setSession, onboardingProfile, onAccountCreated]);

  return (
    <>
      <Pressable
        onPress={() => {
          track('clickGoogleLogin');
          void promptAsync();
        }}
        disabled={!request}
        accessibilityRole="button"
        accessibilityLabel={UI_MESSAGES.AUTH.GOOGLE_CONTINUE}
        style={({ pressed }) => [
          styles.button,
          pressed && styles.pressed,
          !request && styles.disabled,
          style,
        ]}
      >
        {request ? (
          <GoogleGlyph size={20} />
        ) : (
          <ActivityIndicator size="small" color="#4285F4" />
        )}
        <ThemedText type="smallBold" style={styles.label}>
          {UI_MESSAGES.AUTH.GOOGLE_CONTINUE}
        </ThemedText>
      </Pressable>
      {error ? <AuthError message={error} /> : null}
    </>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    width: '100%',
    minHeight: Math.max(TouchTarget, 52),
    paddingHorizontal: 16,
    borderRadius: 10,
    borderWidth: 1,
    backgroundColor: '#FFFFFF',
    borderColor: '#747775',
  },
  label: {
    color: '#1F1F1F',
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600',
    letterSpacing: 0.1,
  },
  pressed: {
    backgroundColor: '#F2F3F4',
  },
  disabled: {
    opacity: 0.6,
  },
});
