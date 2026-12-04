import { Platform, StyleSheet, Text, type TextProps, type TextStyle } from 'react-native';
import { isLoaded } from 'expo-font';

import { Fonts, ThemeColor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export type ThemedTextProps = TextProps & {
  type?: 'default' | 'title' | 'small' | 'smallBold' | 'subtitle' | 'link' | 'linkPrimary' | 'code';
  themeColor?: ThemeColor;
};

export function ThemedText({ style, type = 'default', themeColor, ...rest }: ThemedTextProps) {
  const theme = useTheme();
  const variant = styles[type];
  const typography = StyleSheet.flatten<TextStyle>([variant, style]);
  const weight = typography?.fontWeight === 'bold' ? 700 : Number(typography?.fontWeight ?? 400);
  const family =
    weight >= 800 ? 'PlusJakartaSans_800ExtraBold' :
    weight >= 700 ? 'PlusJakartaSans_700Bold' :
    weight >= 600 ? 'PlusJakartaSans_600SemiBold' :
    weight >= 500 ? 'PlusJakartaSans_500Medium' : Fonts.sans;

  return (
    <Text
      style={[
        { color: theme[themeColor ?? 'text'] },
        variant,
        type === 'linkPrimary' && { color: theme.primary },
        style,
        !typography?.fontFamily && isLoaded(family) && { fontFamily: family, fontWeight: 'normal' },
      ]}
      {...rest}
    />
  );
}

const styles = StyleSheet.create({
  small: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
  },
  smallBold: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '700',
  },
  default: {
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '500',
  },
  title: {
    fontSize: 44,
    fontWeight: '800',
    lineHeight: 52,
    letterSpacing: -1.3,
  },
  subtitle: {
    fontSize: 26,
    lineHeight: 34,
    fontWeight: '700',
    letterSpacing: -0.5,
  },
  link: {
    lineHeight: 30,
    fontSize: 14,
  },
  linkPrimary: {
    lineHeight: 30,
    fontSize: 14,
  },
  code: {
    fontFamily: Fonts.mono,
    fontWeight: Platform.select({ android: 700 }) ?? 500,
    fontSize: 12,
  },
});
