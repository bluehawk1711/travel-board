import { isLoaded } from 'expo-font';
import { forwardRef } from 'react';
import { TextInput, type TextInputProps } from 'react-native';

import { Fonts } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export const ThemedInput = forwardRef<TextInput, TextInputProps>(
  function ThemedInput({ style, placeholderTextColor, ...props }, ref) {
    const theme = useTheme();
    return (
      <TextInput
        ref={ref}
        style={[{ color: theme.text }, isLoaded(Fonts.sans) && { fontFamily: Fonts.sans }, style]}
        placeholderTextColor={placeholderTextColor ?? theme.textSecondary}
        {...props}
      />
    );
  },
);
