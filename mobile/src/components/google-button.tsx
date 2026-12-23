import {
  GoogleOneTapSignIn,
  isCancelledResponse,
  isErrorWithCode,
  isNoSavedCredentialFoundResponse,
  isSuccessResponse,
  statusCodes,
} from 'react-native-nitro-google-signin';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet } from 'react-native';

import { AuthError } from '@/components/auth-shell';
import { GoogleGlyph } from '@/components/google-glyph';
import { ThemedText } from '@/components/themed-text';
import { TouchTarget } from '@/constants/theme';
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
              router.replace('/(tabs)');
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
          pressed && styles.pressed,
          loading && styles.disabled,
          style,
        ]}
      >
        {loading ? (
          <ActivityIndicator size="small" color="#4285F4" />
        ) : (
          <GoogleGlyph size={20} />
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
