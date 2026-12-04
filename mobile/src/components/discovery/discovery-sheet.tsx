import { BottomSheet, Host, RNHostView } from '@expo/ui';
import { imePadding } from '@expo/ui/jetpack-compose/modifiers';
import type { ReactNode } from 'react';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { IconButton } from '@/components/ui/icon-button';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

const keyboardModifiers = Platform.OS === 'android' ? [imePadding()] : undefined;

export function DiscoverySheet({ visible, title, onClose, children }: {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const theme = useTheme();
  return (
    <Host matchContents>
      <BottomSheet
        isPresented={visible}
        onDismiss={onClose}
        snapPoints={['half', 'full']}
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
              <ThemedText type="subtitle" accessibilityRole="header">{title}</ThemedText>
              <IconButton icon="close" label="Close" backgroundColor={theme.backgroundElement} onPress={onClose} />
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
});
