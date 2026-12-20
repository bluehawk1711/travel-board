import {
  GoogleOneTapSignIn,
  isCancelledResponse,
  isErrorWithCode,
  isNoSavedCredentialFoundResponse,
  isSuccessResponse,
  statusCodes,
} from 'react-native-nitro-google-signin';
import { useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@/components/ui/brand-icons';

import { AuthError } from '@/components/auth-shell';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing, TouchTarget } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api, ApiError } from '@/lib/api';
import { track } from '@/lib/analytics';
import { useAuthStore } from '@/lib/auth-store';
import { queryClient } from '@/lib/query-client';
import { UI_MESSAGES, type OnboardingProfileInput } from '@travel-board/shared';

const GOOGLE_WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim();
const GOOGLE_IOS_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID?.trim();
const hasNativeGoogleConfig =
  Boolean(GOOGLE_WEB_CLIENT_ID) &&
  (Platform.OS !== 'ios' || Boolean(GOOGLE_IOS_CLIENT_ID));

if (hasNativeGoogleConfig && GOOGLE_WEB_CLIENT_ID) {
  GoogleOneTapSignIn.configure({
    webClientId: GOOGLE_WEB_CLIENT_ID,
    iosClientId: GOOGLE_IOS_CLIENT_ID,
    autoSelectOnSignIn: false,
  });
}

export function GoogleButton({
  style,
  onboardingProfile,
  onAccountCreated,
}: {
  style?: object;
  onboardingProfile?: OnboardingProfileInput;
  onAccountCreated?: () => Promise<void>;
} = {}) {
  const theme = useTheme();
  const router = useRouter();
  const setSession = useAuthStore((state) => state.setSession);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const continueWithGoogle = async () => {
    track('clickGoogleLogin');
    setError(null);

    if (!hasNativeGoogleConfig) {
      setError(UI_MESSAGES.AUTH.GOOGLE_FAILED);
      return;
    }

    setLoading(true);
    try {
      await GoogleOneTapSignIn.checkPlayServices();

      let response = await GoogleOneTapSignIn.signIn();
      if (isCancelledResponse(response)) return;

      if (isNoSavedCredentialFoundResponse(response)) {
        response = await GoogleOneTapSignIn.createAccount();
      }
      if (isCancelledResponse(response)) return;

      if (isNoSavedCredentialFoundResponse(response)) {
        response = await GoogleOneTapSignIn.presentExplicitSignIn();
      }
      if (isCancelledResponse(response)) return;
      if (!isSuccessResponse(response)) {
        throw new Error(UI_MESSAGES.AUTH.GOOGLE_FAILED);
      }

      const tokens = await api.googleMobile(response.data.idToken, onboardingProfile);
      await onAccountCreated?.();
      queryClient.clear();
      await setSession(tokens);
      router.replace((tokens.user.username ? '/(tabs)' : '/(auth)/username') as Href);
    } catch (err) {
      if (isErrorWithCode(err) && err.code === statusCodes.SIGN_IN_CANCELLED) return;
      setError(
        err instanceof ApiError ? err.message : UI_MESSAGES.AUTH.GOOGLE_FAILED,
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <Pressable
        onPress={() => void continueWithGoogle()}
        disabled={loading}
        accessibilityRole="button"
        accessibilityLabel={UI_MESSAGES.AUTH.GOOGLE_CONTINUE}
        accessibilityState={{ disabled: loading, busy: loading }}
        style={({ pressed }) => [
          styles.button,
          {
            backgroundColor: theme.surfaceCard,
            borderColor: theme.borderSubtle,
          },
          pressed && styles.pressed,
          loading && styles.disabled,
          style,
        ]}
      >
        {loading ? (
          <ActivityIndicator size="small" color={theme.textSecondary} />
        ) : (
          <Ionicons name="logo-google" size={18} color={theme.primary} />
        )}
        <ThemedText type="smallBold">{UI_MESSAGES.AUTH.GOOGLE_CONTINUE}</ThemedText>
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
    gap: Spacing.two,
    width: '100%',
    minHeight: TouchTarget,
    borderRadius: Radius.full,
    borderWidth: 1.5,
  },
  pressed: {
    opacity: 0.85,
    transform: [{ scale: 0.99 }],
  },
  disabled: {
    opacity: 0.6,
  },
});
