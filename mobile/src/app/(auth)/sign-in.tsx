import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  Animated,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMutation } from '@tanstack/react-query';

import {
  AuthDivider,
  AuthError,
  AuthField,
  AuthShell,
} from '@/components/auth-shell';
import { ApiUrlButton } from '@/components/api-url-button';
import { GoogleButton } from '@/components/google-button';
import { ThemedText } from '@/components/themed-text';
import { PillButton } from '@/components/ui/pill-button';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api, ApiError } from '@/lib/api';
import { track } from '@/lib/analytics';
import { useAuthStore } from '@/lib/auth-store';
import { useOnboardingStore } from '@/lib/onboarding-store';
import { queryClient } from '@/lib/query-client';
import { APP, USERNAME_PATTERN, UI_MESSAGES, type OnboardingProfileInput } from '@travel-board/shared';

type AuthMode = 'sign-in' | 'register';

export default function AuthScreen() {
  const theme = useTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{ mode?: string }>();
  const setSession = useAuthStore((state) => state.setSession);
  const onboardingPlan = useOnboardingStore((state) => state.plan);
  const onboardingInterests = useOnboardingStore((state) => state.interests);
  const clearOnboardingProfile = useOnboardingStore((state) => state.clearProfile);

  const [mode, setMode] = useState<AuthMode>(
    params.mode === 'register' ? 'register' : 'sign-in',
  );
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [modeMotion] = useState(() => new Animated.Value(1));

  const signInMutation = useMutation({
    mutationFn: (vars: { email: string; password: string }) =>
      api.login(vars.email, vars.password),
  });
  const signUpMutation = useMutation({
    mutationFn: (vars: {
      username: string;
      email: string;
      password: string;
      onboarding: OnboardingProfileInput;
    }) => api.register(vars.username, vars.email, vars.password, vars.onboarding),
  });
  const submitting = signInMutation.isPending || signUpMutation.isPending;

  const switchMode = useCallback(
    (next: AuthMode) => {
      if (next === mode) return;
      setMode(next);
      setError(null);
      modeMotion.setValue(0);
      Animated.timing(modeMotion, {
        toValue: 1,
        duration: 220,
        useNativeDriver: true,
      }).start();
    },
    [mode, modeMotion],
  );

  useEffect(() => {
    modeMotion.setValue(0);
    Animated.timing(modeMotion, {
      toValue: 1,
      duration: 220,
      useNativeDriver: true,
    }).start();
  }, [mode, modeMotion]);

  const submit = useCallback(async () => {
    if (mode === 'sign-in') {
      if (!email.trim() || !password) {
        setError(UI_MESSAGES.AUTH.EMAIL_PASSWORD_REQUIRED);
        return;
      }
      setError(null);
      track('clickEmailLogin');
      try {
        const tokens = await signInMutation.mutateAsync({
          email: email.trim().toLowerCase(),
          password,
        });
        queryClient.clear();
        await setSession(tokens);
      } catch (err) {
        setError(
          err instanceof ApiError ? err.message : UI_MESSAGES.COMMON.GENERIC_ERROR,
        );
      }
      return;
    }

    if (!username.trim() || !email.trim() || !password) {
      setError(UI_MESSAGES.AUTH.ALL_FIELDS_REQUIRED);
      return;
    }
    if (!USERNAME_PATTERN.test(username.trim().toLowerCase())) {
      setError(UI_MESSAGES.AUTH.USERNAME_INVALID);
      return;
    }
    if (password.length < 8) {
      setError(UI_MESSAGES.AUTH.PASSWORD_TOO_SHORT);
      return;
    }
    if (password !== confirm) {
      setError(UI_MESSAGES.AUTH.PASSWORDS_MISMATCH);
      return;
    }
    setError(null);
    track('clickCreateAccount');
    try {
      const tokens = await signUpMutation.mutateAsync({
        username: username.trim().toLowerCase(),
        email: email.trim().toLowerCase(),
        password,
        onboarding: {
          onboardingPlan,
          onboardingInterests,
        },
      });
      queryClient.clear();
      await clearOnboardingProfile();
      await setSession(tokens);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : UI_MESSAGES.COMMON.GENERIC_ERROR,
      );
    }
  }, [
    mode,
    username,
    email,
    password,
    confirm,
    setSession,
    signInMutation,
    signUpMutation,
    onboardingPlan,
    onboardingInterests,
    clearOnboardingProfile,
  ]);

  const animatedForm = {
    opacity: modeMotion,
    transform: [
      {
        translateX: modeMotion.interpolate({
          inputRange: [0, 1],
          outputRange: [14, 0],
        }),
      },
    ],
  } as const;

  return (
    <View style={styles.screen}>
      <SafeAreaView
        style={[styles.screen, { backgroundColor: theme.background }]}
        edges={['top', 'bottom']}
      >
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            contentContainerStyle={styles.scroll}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <AuthShell
            title={
              mode === 'sign-in'
                ? UI_MESSAGES.AUTH.WELCOME_BACK
                : UI_MESSAGES.AUTH.CREATE_ACCOUNT
            }
            subtitle={
              mode === 'sign-in' ? APP.tagline : UI_MESSAGES.AUTH.JOIN_TAGLINE
            }
            footer={
              <View style={styles.footerRow}>
                <ThemedText type="small" themeColor="textSecondary">
                  {mode === 'sign-in'
                    ? UI_MESSAGES.AUTH.NEW_HERE
                    : UI_MESSAGES.AUTH.HAVE_ACCOUNT}
                </ThemedText>
                <Pressable
                  onPress={() =>
                    switchMode(mode === 'sign-in' ? 'register' : 'sign-in')
                  }
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={
                    mode === 'sign-in'
                      ? UI_MESSAGES.AUTH.CREATE_ACCOUNT
                      : UI_MESSAGES.AUTH.SIGN_IN
                  }
                >
                  <ThemedText
                    type="smallBold"
                    style={[styles.footerLink, { color: theme.primary }]}
                  >
                    {mode === 'sign-in'
                      ? UI_MESSAGES.AUTH.CREATE_ACCOUNT
                      : UI_MESSAGES.AUTH.SIGN_IN}
                  </ThemedText>
                </Pressable>
              </View>
            }
          >
            <Animated.View style={[styles.form, animatedForm]}>
              {mode === 'register' ? (
                <AuthField
                  label={UI_MESSAGES.AUTH.USERNAME_LABEL}
                  value={username}
                  onChangeText={(value) => setUsername(value.toLowerCase())}
                  placeholder={UI_MESSAGES.AUTH.USERNAME_PLACEHOLDER}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="username"
                  textContentType="username"
                  maxLength={20}
                  returnKeyType="next"
                />
              ) : null}
              <AuthField
                label={UI_MESSAGES.AUTH.EMAIL_LABEL}
                value={email}
                onChangeText={setEmail}
                placeholder="you@example.com"
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="email"
                textContentType="emailAddress"
                keyboardType="email-address"
                returnKeyType="next"
              />
              <AuthField
                label={UI_MESSAGES.AUTH.PASSWORD_LABEL}
                value={password}
                onChangeText={setPassword}
                placeholder={mode === 'register' ? 'At least 8 characters' : 'Your password'}
                secureTextEntry
                autoComplete={mode === 'register' ? 'new-password' : 'password'}
                textContentType={mode === 'register' ? 'newPassword' : 'password'}
                returnKeyType={mode === 'register' ? 'next' : 'go'}
                onSubmitEditing={() => {
                  if (mode === 'sign-in') void submit();
                }}
                rightSlot={
                  mode === 'sign-in' ? (
                    <Pressable
                      onPress={() => router.push('/(auth)/forgot-password')}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel={UI_MESSAGES.AUTH.FORGOT_PASSWORD}
                    >
                      <ThemedText type="small" style={[styles.link, { color: theme.primary }]}>
                        {UI_MESSAGES.AUTH.FORGOT_PASSWORD}
                      </ThemedText>
                    </Pressable>
                  ) : undefined
                }
              />
              {mode === 'register' ? (
                <AuthField
                  label={UI_MESSAGES.AUTH.CONFIRM_PASSWORD_LABEL}
                  value={confirm}
                  onChangeText={setConfirm}
                  placeholder="Repeat your password"
                  secureTextEntry
                  autoComplete="new-password"
                  textContentType="newPassword"
                  returnKeyType="go"
                  onSubmitEditing={() => void submit()}
                />
              ) : null}

              {error ? <AuthError message={error} /> : null}

              <PillButton
                label={
                  mode === 'sign-in'
                    ? UI_MESSAGES.AUTH.SIGN_IN
                    : UI_MESSAGES.AUTH.CREATE_ACCOUNT
                }
                onPress={() => void submit()}
                loading={submitting}
                disabled={submitting}
                style={styles.submitButton}
              />

              <AuthDivider label={UI_MESSAGES.AUTH.OR} />

              <GoogleButton
                onboardingProfile={
                  mode === 'register'
                    ? { onboardingPlan, onboardingInterests }
                    : undefined
                }
                onAccountCreated={mode === 'register' ? clearOnboardingProfile : undefined}
              />
            </Animated.View>
            </AuthShell>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
      {mode === 'sign-in' ? <ApiUrlButton /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  scroll: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.five,
    gap: Spacing.four,
  },
  form: {
    gap: Spacing.three,
  },
  submitButton: {
    alignSelf: 'stretch',
  },
  link: {
    textDecorationLine: 'underline',
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 32,
  },
  footerLink: {
    textDecorationLine: 'underline',
  },
});
