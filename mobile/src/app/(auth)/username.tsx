import { Ionicons } from '@/components/ui/brand-icons';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  BackHandler,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AuthError, AuthField, AuthShell } from '@/components/auth-shell';
import { ThemedText } from '@/components/themed-text';
import { PillButton } from '@/components/ui/pill-button';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api, ApiError } from '@/lib/api';
import { useAuthStore } from '@/lib/auth-store';
import { queryKeys } from '@/lib/query-keys';
import { UI_MESSAGES, USERNAME_PATTERN } from '@travel-board/shared';

function suggestUsername(email?: string): string {
  const local = email?.split('@')[0]?.toLowerCase().replace(/[^a-z0-9_]/g, '_') ?? '';
  const trimmed = local.replace(/^_+|_+$/g, '').slice(0, 20);
  return trimmed.length >= 3 ? trimmed : '';
}

export default function UsernameSetupScreen() {
  const theme = useTheme();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { width } = useWindowDimensions();
  const user = useAuthStore((state) => state.user);
  const setUser = useAuthStore((state) => state.setUser);
  const [username, setUsername] = useState(() => suggestUsername(user?.email));
  const [error, setError] = useState<string | null>(null);
  const [complete, setComplete] = useState(false);
  const [saving, setSaving] = useState(false);
  const [swipe] = useState(() => new Animated.Value(0));
  const [success] = useState(() => new Animated.Value(0));
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    Animated.spring(swipe, {
      toValue: 1,
      damping: 22,
      stiffness: 220,
      mass: 0.9,
      useNativeDriver: true,
    }).start();
  }, [swipe]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => subscription.remove();
  }, []);

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    [],
  );

  const submit = useCallback(async () => {
    const normalized = username.trim().toLowerCase();
    if (!USERNAME_PATTERN.test(normalized)) {
      setError(UI_MESSAGES.AUTH.USERNAME_INVALID);
      return;
    }
    setError(null);
    setSaving(true);
    try {
      const { user: updated } = await api.updateMyProfile({ username: normalized });
      queryClient.setQueryData(queryKeys.me(), { user: updated });
      setComplete(true);
      Animated.spring(success, {
        toValue: 1,
        damping: 16,
        stiffness: 180,
        useNativeDriver: true,
      }).start();
      timerRef.current = setTimeout(() => {
        setUser(updated);
        router.replace('/(tabs)');
      }, 900);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : UI_MESSAGES.COMMON.GENERIC_ERROR,
      );
    } finally {
      setSaving(false);
    }
  }, [username, queryClient, success, setUser, router]);

  const animatedContent = {
    opacity: swipe,
    transform: [
      {
        translateX: swipe.interpolate({
          inputRange: [0, 1],
          outputRange: [Math.max(width * 0.45, 160), 0],
        }),
      },
    ],
  } as const;

  const completeMotion = {
    opacity: success,
    transform: [
      {
        scale: success.interpolate({
          inputRange: [0, 1],
          outputRange: [0.82, 1],
        }),
      },
    ],
  } as const;

  return (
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
          <Animated.View style={animatedContent}>
            {complete ? (
              <Animated.View
                style={[
                  styles.completeCard,
                  {
                    backgroundColor: theme.surfaceCard,
                    borderColor: theme.borderSubtle,
                  },
                  completeMotion,
                ]}
                accessibilityLiveRegion="polite"
              >
                <View style={[styles.checkCircle, { backgroundColor: theme.primary }]}>
                  <Ionicons name="checkmark" size={34} color={theme.onPrimary} />
                </View>
                <ThemedText type="subtitle" style={styles.completeTitle}>
                  {UI_MESSAGES.AUTH.SETUP_COMPLETE_TITLE}
                </ThemedText>
                <ThemedText themeColor="textSecondary" style={styles.completeBody}>
                  {UI_MESSAGES.AUTH.SETUP_COMPLETE_BODY}
                </ThemedText>
                <ThemedText type="smallBold" style={{ color: theme.primary }}>
                  @{username.trim().toLowerCase()}
                </ThemedText>
              </Animated.View>
            ) : (
              <AuthShell
                title={UI_MESSAGES.AUTH.USERNAME_TITLE}
                subtitle={UI_MESSAGES.AUTH.USERNAME_SUBTITLE}
              >
                <AuthField
                  label={UI_MESSAGES.AUTH.USERNAME_LABEL}
                  value={username}
                  onChangeText={(value) => {
                    setUsername(value.toLowerCase().replace(/\s+/g, '_'));
                    setError(null);
                  }}
                  placeholder={UI_MESSAGES.AUTH.USERNAME_PLACEHOLDER}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="username-new"
                  textContentType="username"
                  maxLength={20}
                  returnKeyType="go"
                  onSubmitEditing={() => void submit()}
                />
                <ThemedText type="small" themeColor="textSecondary">
                  {UI_MESSAGES.AUTH.USERNAME_HINT}
                </ThemedText>

                {error ? <AuthError message={error} /> : null}

                <PillButton
                  label={UI_MESSAGES.AUTH.USERNAME_SAVE}
                  onPress={() => void submit()}
                  loading={saving}
                  disabled={saving || !username.trim()}
                  style={styles.submitButton}
                />
              </AuthShell>
            )}
          </Animated.View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1 },
  scroll: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.five,
  },
  submitButton: { alignSelf: 'stretch' },
  completeCard: {
    alignItems: 'center',
    alignSelf: 'center',
    width: '100%',
    maxWidth: 440,
    gap: Spacing.three,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.five,
    borderRadius: 24,
    borderWidth: 1,
  },
  checkCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  completeTitle: { textAlign: 'center' },
  completeBody: { textAlign: 'center' },
});
