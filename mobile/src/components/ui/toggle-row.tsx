import { ThemedText } from '@/components/themed-text';
import { Ionicons } from '@/components/ui/brand-icons';
import { Radius, Shadows, Spacing } from '@/constants/theme';
import { useResolvedScheme, useTheme } from '@/hooks/use-theme';
import { hapticFeedback } from '@/lib/haptics';
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

/** Titled row with a tinted icon tile, description and switch. */
export function ToggleRow({
  icon,
  title,
  description,
  value,
  onValueChange,
  disabled = false,
  accent,
}: {
  icon: ComponentProps<typeof Ionicons>['name'];
  title: string;
  description: string;
  value: boolean;
  onValueChange: (next: boolean) => void;
  disabled?: boolean;
  accent?: string;
}) {
  const theme = useTheme();
  const dark = useResolvedScheme() === 'dark';
  const tile = dark ? theme.backgroundElement : '#F1EFEA';
  const track = value ? (accent ?? theme.accent) : dark ? theme.backgroundElement : '#E5E1DA';

  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={title}
      accessibilityHint={description}
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      onPress={() => {
        hapticFeedback('selection');
        onValueChange(!value);
      }}
      style={({ pressed }) => [styles.row, pressed && styles.pressed, disabled && styles.disabled]}
    >
      <View style={[styles.iconTile, { backgroundColor: tile }]}>
        <Ionicons name={icon} size={19} color={theme.text} />
      </View>
      <View style={styles.copy}>
        <ThemedText style={styles.title}>{title}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary" style={styles.description}>
          {description}
        </ThemedText>
      </View>
      <View style={[styles.track, { backgroundColor: track }]}>
        <View style={[styles.thumb, value && styles.thumbOn, Shadows.card]} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingHorizontal: Spacing.three + Spacing.half,
    paddingVertical: Spacing.three,
  },
  pressed: { opacity: 0.82 },
  disabled: { opacity: 0.5 },
  iconTile: {
    width: 42,
    height: 42,
    borderRadius: Radius.md + 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copy: { flex: 1, gap: 2 },
  title: { fontSize: 15, lineHeight: 20, fontWeight: '700' },
  description: { fontSize: 12, lineHeight: 16 },
  track: {
    width: 46,
    height: 28,
    borderRadius: 999,
    padding: 3,
    justifyContent: 'center',
  },
  thumb: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#FFFFFF',
  },
  thumbOn: { alignSelf: 'flex-end' },
});
