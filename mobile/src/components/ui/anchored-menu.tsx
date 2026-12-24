import { useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { IconButton } from '@/components/ui/icon-button';
import { ThemedText } from '@/components/themed-text';
import { Radius, Shadows, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

interface MenuAction {
  key: string;
  label: string;
  danger?: boolean;
  onPress: () => void;
}

export function AnchoredMenu({ label, actions, size = 44, iconSize = 22, variant = 'filled' }: { label: string; actions: MenuAction[]; size?: number; iconSize?: number; variant?: 'filled' | 'plain' }) {
  const theme = useTheme();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const anchor = useRef<View>(null);
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);
  const menuWidth = Math.min(244, width - Spacing.four * 2);
  const menuHeight = Math.min(actions.length * 48 + Spacing.two, Math.floor(height * 0.58));
  const close = () => setPosition(null);

  return (
    <View ref={anchor} collapsable={false}>
      <IconButton icon="ellipsis-horizontal" label={label} size={size} iconSize={iconSize} color={theme.textSecondary} backgroundColor={variant === 'filled' ? theme.backgroundElement : 'transparent'} onPress={() => {
        anchor.current?.measureInWindow((x, y, anchorWidth, anchorHeight) => {
          const below = y + anchorHeight + Spacing.one;
          const bottomEdge = height - insets.bottom - Spacing.two;
          const top = below + menuHeight <= bottomEdge ? below : y - menuHeight - Spacing.one;
          setPosition({
            top: Math.max(insets.top + Spacing.two, top),
            left: Math.max(Spacing.two, Math.min(x + anchorWidth - menuWidth, width - menuWidth - Spacing.two)),
          });
        });
      }} />
      <Modal transparent statusBarTranslucent visible={position !== null} animationType="fade" onRequestClose={close}>
        {position ? (
          <View style={StyleSheet.absoluteFill}>
            <Pressable accessible={false} onPress={close} style={StyleSheet.absoluteFill} />
            <View accessibilityViewIsModal style={[styles.menu, position, { width: menuWidth, maxHeight: menuHeight, backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
              <ScrollView keyboardShouldPersistTaps="handled" bounces={false}>
                {actions.map((action) => (
                  <Pressable accessibilityRole="button" key={action.key} onPress={() => { close(); action.onPress(); }} style={({ pressed }) => [styles.action, pressed && { backgroundColor: theme.backgroundElement }]}>
                    <ThemedText type="smallBold" themeColor={action.danger ? 'danger' : 'text'}>{action.label}</ThemedText>
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          </View>
        ) : null}
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  menu: { position: 'absolute', borderWidth: 1, borderRadius: Radius.lg, padding: Spacing.one, ...Shadows.nav },
  action: { minHeight: 48, justifyContent: 'center', paddingHorizontal: Spacing.three, borderRadius: Radius.md },
});
