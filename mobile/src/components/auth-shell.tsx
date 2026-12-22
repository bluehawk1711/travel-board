import { ThemedInput } from '@/components/ui/themed-input';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { Image } from 'expo-image';
import { MaterialIcons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View } from 'react-native';
import type { TextInputProps } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { APP, UI_MESSAGES } from '@travel-board/shared';

/**
 * Shared building blocks for the (auth) screens (sign-in / sign-up).
 *
 * Terra Nova layout: centered brand header on the warm parchment canvas, form
 * fields inside a raised surface card, optional footer row underneath.
 * Screens compose these instead of hand-rolling their own layout (AGENTS §4).
 */

/** Compact form column so fields stay comfortable on tablets. */
const FORM_MAX_WIDTH = 440;

export interface AuthShellProps {
  title: string;
  subtitle?: string;
  /** Fields + actions rendered inside the surface card. */
  children: ReactNode;
  /** Optional row rendered under the card (e.g. "New here? Create account"). */
  footer?: ReactNode;
}

export function AuthShell({ title, subtitle, children, footer }: AuthShellProps) {
  return (
    <View style={styles.shell}>
      <View style={styles.hero}>
        <Image source={require('@/assets/images/onboarding/discover-coastal.jpg')} style={StyleSheet.absoluteFill} contentFit="cover" />
        <View style={styles.heroShade} />
        <Image source={require('@/assets/brand/outscout-wordmark-white.png')} style={styles.logo} contentFit="contain" accessibilityLabel={APP.name} />
      </View>
      <View style={styles.brand}>
        <ThemedText type="title" style={styles.title} accessibilityRole="header">{title}</ThemedText>
        {subtitle ? <ThemedText themeColor="textSecondary">{subtitle}</ThemedText> : null}
      </View>
      <View style={styles.card}>{children}</View>

      {footer ? <View style={styles.footer}>{footer}</View> : null}
    </View>
  );
}

export interface AuthFieldProps extends TextInputProps {
  /** Persistent label above the input (placeholders are examples only). */
  label: string;
  /** Trailing slot on the label row (e.g. the "Forgot password?" link). */
  rightSlot?: ReactNode;
}

type FieldFocusEvent = Parameters<NonNullable<TextInputProps['onFocus']>>[0];
type FieldBlurEvent = Parameters<NonNullable<TextInputProps['onBlur']>>[0];

/** Labeled text input with a terracotta focus ring.
 * Password fields (`secureTextEntry`) render an inline eye toggle that
 * reveals/hides the value. */
export function AuthField({
  label,
  rightSlot,
  style,
  onFocus,
  onBlur,
  secureTextEntry,
  ...rest
}: AuthFieldProps) {
  const theme = useTheme();
  const [focused, setFocused] = useState(false);
  const [revealed, setRevealed] = useState(false);

  const handleFocus = (e: FieldFocusEvent) => {
    setFocused(true);
    onFocus?.(e);
  };
  const handleBlur = (e: FieldBlurEvent) => {
    setFocused(false);
    onBlur?.(e);
  };

  const shell = {
    backgroundColor: theme.backgroundElement,
    borderColor: focused ? theme.primary : theme.borderSubtle,
  };

  return (
    <View style={styles.field}>
      <View style={styles.labelRow}>
        <ThemedText type="smallBold" themeColor="textSecondary">
          {label}
        </ThemedText>
        {rightSlot}
      </View>
      {secureTextEntry ? (
        <View style={[styles.input, styles.passwordRow, shell]}>
          <ThemedInput
            placeholderTextColor={theme.textSecondary}
            selectionColor={theme.primary}
            {...rest}
            secureTextEntry={!revealed}
            onFocus={handleFocus}
            onBlur={handleBlur}
            style={[styles.passwordInput, { color: theme.text }, style]}
          />
          <Pressable
            onPress={() => setRevealed((value) => !value)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={
              revealed ? UI_MESSAGES.AUTH.HIDE_PASSWORD : UI_MESSAGES.AUTH.SHOW_PASSWORD
            }
            style={styles.eye}
          >
            <MaterialIcons
              name={revealed ? 'visibility-off' : 'visibility'}
              size={20}
              color={theme.textSecondary}
            />
          </Pressable>
        </View>
      ) : (
        <ThemedInput
          placeholderTextColor={theme.textSecondary}
          selectionColor={theme.primary}
          {...rest}
          onFocus={handleFocus}
          onBlur={handleBlur}
          style={[
            styles.input,
            shell,
            { color: theme.text },
            style,
          ]}
        />
      )}
    </View>
  );
}

/** Inline error banner (tinted surface + danger accent bar). */
export function AuthError({ message }: { message: string }) {
  const theme = useTheme();

  return (
    <View
      role="alert"
      style={[
        styles.error,
        {
          backgroundColor: theme.backgroundElement,
          borderLeftColor: theme.danger,
        },
      ]}
    >
      <MaterialIcons
        name="error-outline"
        size={18}
        color={theme.danger}
        style={styles.errorIcon}
      />
      <ThemedText type="small" style={[styles.errorText, { color: theme.danger }]}>
        {message}
      </ThemedText>
    </View>
  );
}

/** "— or —" separator between the form and the Google button. */
export function AuthDivider({ label }: { label: string }) {
  const theme = useTheme();

  return (
    <View style={styles.dividerRow}>
      <View style={[styles.dividerLine, { backgroundColor: theme.borderSubtle }]} />
      <ThemedText type="small" themeColor="textSecondary">
        {label}
      </ThemedText>
      <View style={[styles.dividerLine, { backgroundColor: theme.borderSubtle }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  shell: {
    width: '100%',
    maxWidth: FORM_MAX_WIDTH,
    alignSelf: 'center',
    gap: Spacing.four,
  },
  brand: {
    alignItems: 'flex-start',
    gap: Spacing.two,
  },
  hero: { minHeight: 142, justifyContent: 'flex-end', borderRadius: Radius.xl, overflow: 'hidden', padding: Spacing.four },
  heroShade: { ...StyleSheet.absoluteFill, backgroundColor: '#11111155' },
  logo: { width: 124, height: 42 },
  title: { fontSize: 35, lineHeight: 40 },
  card: { gap: Spacing.three },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  field: {
    gap: 6,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
    minHeight: 20,
  },
  input: {
    borderWidth: 1.5,
    borderRadius: Radius.lg,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two + Spacing.half,
    fontSize: 16,
  },
  passwordRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.half,
  },
  passwordInput: {
    flex: 1,
    padding: 0,
    fontSize: 16,
  },
  eye: {
    paddingHorizontal: Spacing.half,
    justifyContent: 'center',
  },
  error: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.two,
    width: '100%',
    borderRadius: Radius.md,
    borderLeftWidth: 3,
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
  },
  errorIcon: {
    marginTop: 1,
  },
  errorText: {
    flex: 1,
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  dividerLine: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
  },
});
