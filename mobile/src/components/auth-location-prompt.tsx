import { BRAND_COLORS, UI_MESSAGES } from '@travel-board/shared';
import { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Ionicons } from '@/components/ui/brand-icons';
import { PillButton } from '@/components/ui/pill-button';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useDeviceLocationStore } from '@/lib/device-location';
import { hapticFeedback } from '@/lib/haptics';

/** Asks for foreground location before login so discovery starts near the user. */
export function AuthLocationPrompt() {
  const theme = useTheme();
  const location = useDeviceLocationStore((state) => state.location);
  const requestLocation = useDeviceLocationStore((state) => state.request);
  const [busy, setBusy] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [denied, setDenied] = useState(false);

  if (dismissed) return null;

  if (location) {
    return (
      <View
        style={[
          styles.card,
          {
            backgroundColor: theme.surfaceCard,
            borderColor: theme.borderSubtle,
          },
        ]}
      >
        <View
          style={[styles.iconWrap, { backgroundColor: theme.backgroundElement }]}
        >
          <Ionicons
            name="checkmark-circle"
            size={20}
            color={theme.accent}
          />
        </View>
        <View style={styles.copy}>
          <ThemedText type="smallBold">
            {UI_MESSAGES.LOCATION.ON_TITLE}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {location.city
              ? `${UI_MESSAGES.LOCATION.ON_BODY} · ${location.city}`
              : UI_MESSAGES.LOCATION.ON_BODY}
          </ThemedText>
        </View>
      </View>
    );
  }

  const allow = async () => {
    setBusy(true);
    const next = await requestLocation();
    setBusy(false);
    if (next) {
      setDenied(false);
      hapticFeedback('success');
    } else {
      setDenied(true);
      hapticFeedback('error');
    }
  };

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle },
      ]}
    >
      <View style={styles.headerRow}>
        <View
          style={[styles.iconWrap, { backgroundColor: theme.accentSoft }]}
        >
          <Ionicons name="location" size={20} color={theme.accent} />
        </View>
        <View style={styles.copy}>
          <ThemedText type="smallBold">
            {UI_MESSAGES.LOCATION.TITLE}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {denied ? UI_MESSAGES.LOCATION.DENIED_BODY : UI_MESSAGES.LOCATION.BODY}
          </ThemedText>
        </View>
      </View>
      <View style={styles.actions}>
        <PillButton
          compact
          label={
            denied
              ? UI_MESSAGES.LOCATION.OPEN_SETTINGS
              : UI_MESSAGES.LOCATION.ALLOW
          }
          loading={busy}
          disabled={busy}
          backgroundColor={theme.accent}
          textColor={BRAND_COLORS.charcoal}
          onPress={() => {
            if (denied) void Linking.openSettings();
            else void allow();
          }}
        />
        <PillButton
          compact
          variant="ghost"
          label={UI_MESSAGES.LOCATION.NOT_NOW}
          disabled={busy}
          onPress={() => setDismissed(true)}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: Radius.lg,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  iconWrap: {
    width: 38,
    height: 38,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  copy: { flex: 1, minWidth: 0, gap: 2 },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
});
