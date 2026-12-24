import type { ComponentProps, ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Ionicons } from '@/components/ui/brand-icons';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** Labeled menu row: icon, title, one-line explanation and a chevron. */
export function ActionRow({
  icon,
  label,
  description,
  onPress,
  badge = 0,
  danger = false,
  disabled = false,
  grouped = false,
  trailing,
}: {
  icon: ComponentProps<typeof Ionicons>['name'];
  label: string;
  description?: string;
  onPress: () => void;
  badge?: number;
  danger?: boolean;
  disabled?: boolean;
  /** Render inside a shared card container without its own border. */
  grouped?: boolean;
  /** Extra content shown before the chevron (for example avatar stacks). */
  trailing?: ReactNode;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={description ? `${label}. ${description}` : label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        grouped ? styles.groupedRow : styles.row,
        grouped 
          ? (pressed ? { backgroundColor: theme.backgroundElement } : null)
          : { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle },
        !grouped && pressed && styles.pressed,
        disabled && styles.disabled,
      ]}
    >
      <View
        style={[
          styles.iconWrap,
          { backgroundColor: danger ? `${theme.danger}1A` : theme.backgroundElement },
        ]}
      >
        <Ionicons name={icon} size={19} color={danger ? theme.danger : theme.text} />
      </View>
      <View style={styles.text}>
        <ThemedText type="smallBold" style={danger ? { color: theme.danger } : undefined}>
          {label}
        </ThemedText>
        {description ? (
          <ThemedText type="small" themeColor="textSecondary" numberOfLines={2}>
            {description}
          </ThemedText>
        ) : null}
      </View>
      {trailing}
      {badge > 0 ? (
        <View style={[styles.badge, { backgroundColor: theme.primary }]}>
          <ThemedText style={[styles.badgeText, { color: theme.onPrimary }]}>{badge}</ThemedText>
        </View>
      ) : null}
      <Ionicons name="chevron-forward" size={18} color={theme.textSecondary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    minHeight: 58,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: Radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  groupedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    minHeight: 64,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { flex: 1, gap: 1 },
  badge: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontSize: 11, lineHeight: 14, fontWeight: '800' },
  pressed: { opacity: 0.78 },
  disabled: { opacity: 0.5 },
});
