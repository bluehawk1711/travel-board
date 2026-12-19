import { Ionicons } from '@/components/ui/brand-icons';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { AppSheet } from '@/components/ui/app-sheet';
import { ThemedInput } from '@/components/ui/themed-input';
import { PillButton } from '@/components/ui/pill-button';
import { Radius, Shadows, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import {
  BUILD_DEFAULT_API_URL,
  normalizeApiUrl,
  useApiUrl,
  useApiUrlStore,
} from '@/lib/api-url-store';
import { disconnectSocket } from '@/lib/socket';
import { UI_MESSAGES } from '@travel-board/shared';

/**
 * Always-visible Android shortcut for the runtime API URL override.
 *
 * Mounted once in the root layout so it is reachable from every screen in both
 * debug and release builds. The Settings connection panel still exposes the
 * same control.
 */
export function ApiUrlButton() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const currentApiUrl = useApiUrl();
  const setApiUrl = useApiUrlStore((state) => state.setUrl);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(currentApiUrl);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const savedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
    },
    [],
  );

  const openSheet = useCallback(() => {
    setDraft(currentApiUrl);
    setError(null);
    setSaved(false);
    setOpen(true);
  }, [currentApiUrl]);

  const applyUrlChange = useCallback(
    async (value: string) => {
      if (value.trim() && !normalizeApiUrl(value)) {
        setError(UI_MESSAGES.SETTINGS.API_URL_INVALID);
        return;
      }
      setError(null);
      await setApiUrl(value);
      disconnectSocket();
      queryClient.clear();
      setSaved(true);
      savedTimerRef.current = setTimeout(() => setSaved(false), 2000);
    },
    [queryClient, setApiUrl],
  );

  const resetUrl = useCallback(() => {
    setDraft(BUILD_DEFAULT_API_URL);
    void applyUrlChange('');
  }, [applyUrlChange]);

  if (Platform.OS !== 'android') return null;

  const inputStyle = [
    styles.input,
    {
      backgroundColor: theme.backgroundElement,
      borderColor: theme.borderSubtle,
      color: theme.text,
    },
  ];

  return (
    <>
      <Pressable
        onPress={openSheet}
        accessibilityRole="button"
        accessibilityLabel={UI_MESSAGES.SETTINGS.API_URL_QUICK_LABEL}
        hitSlop={8}
        style={({ pressed }) => [
          styles.button,
          {
            top: insets.top + 6,
            backgroundColor: theme.surfaceCard,
            borderColor: theme.borderSubtle,
          },
          Shadows.card,
          pressed && styles.pressed,
        ]}
      >
        <Ionicons name="link-outline" size={16} color={theme.primary} />
        <ThemedText type="smallBold" style={styles.label}>
          API
        </ThemedText>
      </Pressable>

      {open ? (
        <AppSheet
          visible
          title={UI_MESSAGES.SETTINGS.API_URL_QUICK_TITLE}
          onClose={() => setOpen(false)}
          expanded
        >
          <ThemedText type="small" themeColor="textSecondary">
            {UI_MESSAGES.SETTINGS.API_URL_HINT}
          </ThemedText>
          <ThemedInput
            style={inputStyle}
            value={draft}
            onChangeText={(text) => {
              setDraft(text);
              setError(null);
            }}
            placeholder={BUILD_DEFAULT_API_URL}
            placeholderTextColor={theme.textSecondary}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            textContentType="URL"
          />
          {error ? (
            <ThemedText type="small" style={{ color: theme.danger }}>
              {error}
            </ThemedText>
          ) : null}
          {saved ? (
            <View style={styles.savedRow}>
              <Ionicons name="checkmark-circle" size={15} color={theme.tertiary} />
              <ThemedText type="small" style={{ color: theme.tertiary }}>
                {UI_MESSAGES.SETTINGS.API_URL_QUICK_SAVED}
              </ThemedText>
            </View>
          ) : null}
          <View style={styles.buttonRow}>
            <PillButton
              label={UI_MESSAGES.SETTINGS.API_URL_SAVE}
              onPress={() => void applyUrlChange(draft)}
              style={styles.flexButton}
            />
            <PillButton
              label={UI_MESSAGES.SETTINGS.API_URL_RESET}
              variant="ghost"
              onPress={resetUrl}
              style={styles.flexButton}
            />
          </View>
        </AppSheet>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  button: {
    position: 'absolute',
    left: 8,
    zIndex: 1000,
    elevation: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: Spacing.two,
    height: 34,
    borderRadius: Radius.full,
    borderWidth: 1,
  },
  label: { fontSize: 11, letterSpacing: 0.4 },
  pressed: { opacity: 0.75 },
  input: {
    borderWidth: 1,
    borderRadius: Radius.md + 2,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two + Spacing.half,
    fontSize: 15,
  },
  savedRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  buttonRow: { flexDirection: 'row', gap: Spacing.two },
  flexButton: { flex: 1 },
});
