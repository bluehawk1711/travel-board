/** Mobile palette and sizing tokens shared by app surfaces. */

import '@/global.css';

import { Platform } from 'react-native';

import { THEME } from '@travel-board/shared';

function color<K extends keyof typeof THEME.colors>(
  token: K,
  mode: 'light' | 'dark',
): string {
  return THEME.colors[token][mode];
}

export const Colors = {
  light: {
    text: '#18191B',
    background: '#FFFFFF',
    backgroundElement: '#F3F4F5',
    backgroundSelected: '#E4E6EA',
    textSecondary: '#535861',
    surfaceCard: '#FFFFFF',
    primary: color('primary', 'light'),
    primaryDark: '#9B331C',
    primaryContainer: '#FCEBE5',
    onPrimary: '#19130F',
    tertiary: '#256347',
    tertiaryLight: '#E7F3EC',
    /** Bookmark saves, ratings, editor picks (golden hour). */
    golden: '#805C16',
    /** Maps, transit, AI accents, info toasts/badges (ocean cyan). */
    info: '#2E5F8E',
    /** Text/icons composited over photography. */
    onImage: color('onImage', 'light'),
    borderSubtle: '#DCE0E5',
    scrim: color('scrim', 'light'),
    overlay: 'rgba(25, 23, 22, 0.45)',
    danger: '#A8232C',
    chatAccent: '#9B331C',
    chatOnAccent: '#FFFFFF',
    chatBackground: '#FAF8F5',
    chatSurface: '#FFFFFF',
    chatMuted: '#F1EEEB',
    chatOutgoing: '#FCE8E0',
    chatBorder: '#E5DFD8',
  },
  dark: {
    text: '#F5F6F8',
    background: '#121315',
    backgroundElement: '#222429',
    backgroundSelected: '#353841',
    textSecondary: '#B7BCC7',
    surfaceCard: '#1B1D21',
    primary: color('primary', 'dark'),
    primaryDark: '#FFA58C',
    primaryContainer: '#3B2520',
    onPrimary: '#19130F',
    tertiary: '#86D4A8',
    tertiaryLight: '#24392E',
    golden: '#F3C86D',
    info: '#9CC8F2',
    onImage: color('onImage', 'dark'),
    borderSubtle: '#393D47',
    scrim: color('scrim', 'dark'),
    overlay: 'rgba(0, 0, 0, 0.5)',
    danger: '#FFA3A6',
    chatAccent: '#FFA58C',
    chatOnAccent: '#19130F',
    chatBackground: '#121315',
    chatSurface: '#222429',
    chatMuted: '#292C32',
    chatOutgoing: '#3B2520',
    chatBorder: '#393D47',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

// ── Fonts ────────────────────────────────────────────────────────────────
export const Fonts = Platform.select({
  ios: {
    sans: 'PlusJakartaSans_400Regular',
    serif: 'ui-serif',
    rounded: 'ui-rounded',
    mono: 'ui-monospace',
  },
  default: {
    sans: 'PlusJakartaSans_400Regular',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'PlusJakartaSans_400Regular',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

// ── Spacing ──────────────────────────────────────────────────────────────
// 1:1 from `shared/THEME.spacing`. Mobile `Spacing` uses a `one`/`two`...
// naming; the values map exactly.

export const Spacing = {
  half: THEME.spacing.half,
  one: THEME.spacing.xs,
  two: THEME.spacing.sm,
  three: THEME.spacing.md,
  four: THEME.spacing.lg,
  five: THEME.spacing.xl,
  six: THEME.spacing['2xl'],
} as const;

// ── Radius ───────────────────────────────────────────────────────────────
// 1:1 from `shared/THEME.radii`.

export const Radius = {
  sm: THEME.radii.sm,
  md: THEME.radii.md,
  lg: THEME.radii.lg,
  xl: THEME.radii.xl,
  xxl: THEME.radii['2xl'],
  full: THEME.radii.full,
} as const;

// ── Shadows ──────────────────────────────────────────────────────────────
// Platform-specific shadow presets derived from `shared/THEME.shadows`.
// Mobile needs RN shadow objects (shadowColor/Offset/Opacity/Radius +
// Android elevation); web uses the CSS strings from shared.

export const Shadows = (() => {
  const card = {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.06,
    shadowRadius: 24,
    elevation: 3,
  };
  const nav = {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.12,
    shadowRadius: 36,
    elevation: 8,
  };
  const fab = {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.12,
    shadowRadius: 24,
    elevation: 4,
  };
  return { card, nav, fab };
})();

// ── Layout tokens ────────────────────────────────────────────────────────

/** Minimum touch target from DESIGN.md (48dp height). */
export const TouchTarget = THEME.touchTarget;

/** Bottom tab bar inset per platform (mobile only). */
export const BottomTabInset =
  (Platform.OS === 'ios' ? THEME.bottomTabInset.ios : THEME.bottomTabInset.android) ??
  0;

/** Max content width for centered layouts (px). */
export const MaxContentWidth = THEME.maxContentWidth;
