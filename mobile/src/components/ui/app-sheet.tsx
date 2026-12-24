import { BottomSheet, Host, RNHostView } from '@expo/ui';
import { imePadding } from '@expo/ui/jetpack-compose/modifiers';
import type { ReactNode } from 'react';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';
import { UI_MESSAGES } from '@travel-board/shared';

import { ThemedText } from '@/components/themed-text';
import { IconButton } from '@/components/ui/icon-button';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

const keyboardModifiers = Platform.OS === 'android' ? [imePadding()] : undefined;

export function AppSheet({ visible = true, title, subtitle, leading, onClose, children, expanded = false }: {
  visible?: boolean;
  title: string;
  subtitle?: string;
  leading?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  expanded?: boolean;
}) {
  const theme = useTheme();
  return (
    <Host matchContents>
      <BottomSheet
        isPresented={visible}
        onDismiss={onClose}
        snapPoints={expanded ? ['full'] : ['half', 'full']}
        containerColor={theme.background}
        contentColor={theme.text}
        contentPadding={0}
        modifiers={keyboardModifiers}
      >
        <RNHostView>
          <ScrollView
            automaticallyAdjustKeyboardInsets
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.content}
          >
            <View style={styles.header}>
              {leading ? <View style={styles.leading}>{leading}</View> : null}
              <View style={styles.heading}>
                <ThemedText style={styles.title} type="subtitle" accessibilityRole="header">{title}</ThemedText>
                {subtitle ? <ThemedText type="small" themeColor="textSecondary">{subtitle}</ThemedText> : null}
              </View>
              <IconButton icon="close" label={UI_MESSAGES.COMMON.CLOSE} backgroundColor={theme.backgroundElement} onPress={onClose} />
            </View>
            {children}
          </ScrollView>
        </RNHostView>
      </BottomSheet>
    </Host>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: Spacing.four, paddingBottom: Spacing.six, gap: Spacing.three },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  leading: { marginRight: 2 },
  heading: { flex: 1, gap: 2 },
  title: { flexShrink: 1 },
});
