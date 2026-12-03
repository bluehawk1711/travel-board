import { Ionicons } from '@/components/ui/brand-icons';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radius, Shadows, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useTipsStore, type TipId } from '@/lib/tips-store';

/**
 * One dismissible first-run tip (EDITOR_V2_PLAN.md Phase 5).
 *
 * The banner explains one next step and disappears for good once the user
 * dismisses it — the seen list lives in AsyncStorage (`lib/tips-store.ts`).
 */
export function FirstRunTip({
  tipId,
  text,
  icon = 'bulb-outline',
}: {
  tipId: TipId;
  text: string;
  icon?: keyof typeof Ionicons.glyphMap;
}) {
  const theme = useTheme();
  const seen = useTipsStore((state) => state.seen);
  const hydrated = useTipsStore((state) => state.hydrated);
  const markSeen = useTipsStore((state) => state.markSeen);

  if (!hydrated || seen.includes(tipId)) return null;

  return (
    <View
      style={[
        styles.wrap,
        {
          backgroundColor: theme.surfaceCard,
          borderColor: theme.borderSubtle,
        },
        Shadows.card,
      ]}
    >
      <Ionicons name={icon} size={16} color={theme.golden} />
      <ThemedText type="small" style={styles.text}>
        {text}
      </ThemedText>
      <Pressable
        onPress={() => void markSeen(tipId)}
        hitSlop={8}
        accessibilityLabel="Dismiss tip"
      >
        <Ionicons name="close" size={16} color={theme.textSecondary} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderWidth: 1,
    borderRadius: Radius.lg,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  text: { flex: 1 },
});
