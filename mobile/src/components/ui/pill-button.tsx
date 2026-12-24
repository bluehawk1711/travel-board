import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import type { ReactNode } from 'react';

import { ThemedText } from '@/components/themed-text';
import { Radius, Shadows, Spacing, TouchTarget } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { hapticFeedback } from '@/lib/haptics';

export type PillVariant = 'primary' | 'secondary' | 'ghost';

/**
 * Terra Nova pill button (DESIGN.md §Buttons): fully rounded, saturated
 * terracotta primary, warm sand secondary, bordered ghost. Minimum 48dp touch
 * target. One implementation for the whole app — screens never hand-roll
 * button styles.
 */
export function PillButton({
  label,
  onPress,
  variant = 'primary',
  disabled = false,
  loading = false,
  compact = false,
  icon,
  leadingIcon,
  style,
  backgroundColor,
  textColor,
}: {
  label: string;
  onPress: () => void;
  variant?: PillVariant;
  disabled?: boolean;
  loading?: boolean;
  /** Chips/compact controls: 36dp instead of the 48dp touch target. */
  compact?: boolean;
  /** Optional trailing icon rendered after the label (e.g. an arrow). */
  icon?: ReactNode;
  /** Optional leading icon rendered before the label (e.g. an eye or check). */
  leadingIcon?: ReactNode;
  style?: object;
  /** Optional brand accent for flows whose primary action uses a contextual color. */
  backgroundColor?: string;
  textColor?: string;
}) {
  const theme = useTheme();
  const inactive = disabled || loading;

  const background = backgroundColor ?? (
    variant === 'primary'
      ? theme.primary
      : variant === 'secondary'
        ? theme.backgroundElement
        : 'transparent'
  );
  // An explicit accent fill always gets white semibold text unless stated.
  const color = textColor ?? (
    backgroundColor
      ? theme.onAccent
      : variant === 'primary'
        ? theme.onPrimary
        : theme.text
  );

  return (
    <Pressable
      onPress={() => {
        if (variant === 'primary') hapticFeedback('light');
        onPress();
      }}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: inactive, busy: loading }}
      style={({ pressed }) => [
        styles.base,
        {
          backgroundColor: background,
          minHeight: compact ? 36 : TouchTarget,
          paddingHorizontal: compact ? Spacing.three : Spacing.four,
        },
        variant === 'primary' && !inactive ? Shadows.fab : null,
        variant === 'ghost' && { borderWidth: 1.5, borderColor: theme.borderSubtle },
        pressed && styles.pressed,
        inactive && styles.disabled,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={color} size="small" />
      ) : (
        <>
          {leadingIcon ? <View>{leadingIcon}</View> : null}
          <ThemedText type="smallBold" style={{ color, fontWeight: '600' }}>
            {label}
          </ThemedText>
          {icon ? <View>{icon}</View> : null}
        </>
      )}
    </Pressable>
  );
}

/** Category filter chip (DESIGN.md §Chips): active = on-surface fill. */
export function Chip({
  label,
  active,
  onPress,
  accent,
  onAccent,
  disabled = false,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
  /** Optional active tint (e.g. tertiary for "confirmed"). */
  accent?: string;
  onAccent?: string;
  disabled?: boolean;
}) {
  const theme = useTheme();
  const background = active ? (accent ?? theme.text) : theme.surfaceCard;
  const color = active
    ? accent
      ? onAccent ?? theme.onAccent
      : theme.background
    : theme.textSecondary;

  return (
    <Pressable
      onPress={() => {
        hapticFeedback('selection');
        onPress();
      }}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ selected: active, disabled }}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: background,
          borderColor: active ? 'transparent' : theme.borderSubtle,
        },
        pressed && styles.pressed,
        disabled && styles.disabled,
      ]}
    >
      <ThemedText type="smallBold" style={{ color }}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

/** Small rounded status badge (e.g. "Itinerary", "Private", "Top Pick"). */
export function Badge({
  label,
  tone = 'neutral',
  uppercase = true,
  style,
}: {
  label: string;
  tone?: 'neutral' | 'primary' | 'tertiary' | 'glass';
  uppercase?: boolean;
  style?: object;
}) {
  const theme = useTheme();
  const map = {
    neutral: { bg: theme.backgroundElement, fg: theme.textSecondary },
    primary: { bg: theme.primaryContainer, fg: theme.primaryDark },
    tertiary: { bg: theme.tertiaryLight, fg: theme.tertiary },
    glass: { bg: theme.overlay, fg: theme.onImage },
  } as const;
  const { bg, fg } = map[tone];

  return (
    <View style={[styles.badge, { backgroundColor: bg }, style]}>
      <ThemedText style={[styles.badgeText, { color: fg }, !uppercase && styles.badgeTextNormal]}>{label}</ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: Radius.full,
    flexDirection: 'row',
    gap: Spacing.two,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chip: {
    borderRadius: Radius.full,
    borderWidth: 1,
    paddingHorizontal: Spacing.three,
    minHeight: 36,
    paddingVertical: Spacing.one,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.half,
    alignSelf: 'flex-start',
  },
  badgeText: {
    fontSize: 10,
    lineHeight: 14,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  badgeTextNormal: {
    fontSize: 11,
    letterSpacing: 0,
    textTransform: 'none',
  },
  pressed: { opacity: 0.85, transform: [{ scale: 0.98 }] },
  disabled: { opacity: 0.5 },
});
