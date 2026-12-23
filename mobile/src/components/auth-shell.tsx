import { ThemedInput } from '@/components/ui/themed-input';
import { useState } from 'react';
import type { ComponentProps, ReactNode } from 'react';
import { Image } from 'expo-image';
import { MaterialIcons } from '@expo/vector-icons';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import type { TextInputProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Radius, Shadows, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { UI_MESSAGES } from '@travel-board/shared';

/**
 * Shared building blocks for the (auth) screens (sign-in / sign-up).
 *
 * Full-screen photo background with a rounded bottom card that holds the
 * heading, form fields, actions and footer. The photo is the only thing in the
 * top area — no logo is drawn over it.
 */

export interface AuthShellProps {
  title: string;
  subtitle?: string;
  /** Fields + actions rendered inside the card. */
  children: ReactNode;
  /** Optional row rendered under the form (e.g. "New here? Create account"). */
  footer?: ReactNode;
}

export function AuthShell({ title, subtitle, children, footer }: AuthShellProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={styles.shell}>
      <Image
        source={require('@/assets/images/onboarding/discover-coastal.jpg')}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
      />
      <View style={styles.imageShade} />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.topSpace} pointerEvents="none" />
        <View
          style={[
            styles.card,
            {
              backgroundColor: theme.background,
              paddingBottom: insets.bottom + Spacing.four,
            },
            Shadows.card,
          ]}
        >
          <View style={[styles.grabber, { backgroundColor: theme.backgroundSelected }]} />
          <ScrollView
            style={styles.flex}
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.heading}>
              <ThemedText type="subtitle" style={styles.title} accessibilityRole="header">
                {title}
              </ThemedText>
              <View style={[styles.titleUnderline, { backgroundColor: theme.accent }]} />
              {subtitle ? (
                <ThemedText type="small" themeColor="textSecondary" style={styles.subtitle}>
                  {subtitle}
                </ThemedText>
              ) : null}
            </View>
            <View style={styles.cardBody}>{children}</View>
            {footer ? <View style={styles.footer}>{footer}</View> : null}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

export interface AuthFieldProps extends TextInputProps {
  /** Used as the accessibility label (placeholders are examples only). */
  label: string;
  /** Leading icon inside the field (e.g. mail, lock). */
  icon?: ComponentProps<typeof MaterialIcons>['name'];
}

type FieldFocusEvent = Parameters<NonNullable<TextInputProps['onFocus']>>[0];
type FieldBlurEvent = Parameters<NonNullable<TextInputProps['onBlur']>>[0];

/** Rounded text field with a leading icon and an accent focus ring.
 * Password fields (`secureTextEntry`) render an inline eye toggle that
 * reveals/hides the value. */
export function AuthField({
  label,
  icon,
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

  return (
    <View
      style={[
        styles.inputShell,
        {
          backgroundColor: theme.surfaceCard,
          borderColor: focused ? theme.accent : theme.borderSubtle,
        },
      ]}
    >
      {icon ? (
        <MaterialIcons name={icon} size={20} color={theme.textSecondary} style={styles.leadingIcon} />
      ) : null}
      <ThemedInput
        placeholderTextColor={theme.textSecondary}
        selectionColor={theme.accent}
        accessibilityLabel={label}
        {...rest}
        secureTextEntry={secureTextEntry ? !revealed : false}
        onFocus={handleFocus}
        onBlur={handleBlur}
        style={[styles.inputText, { color: theme.text }, style]}
      />
      {secureTextEntry ? (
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
      ) : null}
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

/** "— or continue with —" separator between the form and the social buttons. */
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
  shell: { flex: 1, backgroundColor: '#111111' },
  flex: { flex: 1 },
  imageShade: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(17, 17, 17, 0.06)' },
  topSpace: { height: '33%', minHeight: 150 },
  card: {
    flex: 1,
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.two,
    gap: Spacing.two,
  },
  grabber: {
    width: 44,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: Spacing.one,
  },
  scrollContent: {
    gap: Spacing.four,
    paddingTop: Spacing.one,
    paddingBottom: Spacing.two,
  },
  heading: { alignItems: 'center', gap: Spacing.two },
  title: {
    fontSize: 24,
    lineHeight: 30,
    fontWeight: '800',
    textAlign: 'center',
  },
  titleUnderline: {
    width: 38,
    height: 3,
    borderRadius: 2,
  },
  subtitle: { textAlign: 'center' },
  cardBody: { gap: Spacing.three },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    flexWrap: 'wrap',
    paddingTop: Spacing.one,
  },
  inputShell: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    minHeight: 54,
    borderWidth: 1.5,
    borderRadius: Radius.lg,
    paddingHorizontal: Spacing.three,
  },
  leadingIcon: {
    marginTop: 1,
  },
  inputText: {
    flex: 1,
    paddingVertical: Spacing.two + Spacing.half,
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
