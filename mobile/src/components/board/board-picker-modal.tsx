import { Ionicons } from '@/components/ui/brand-icons';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Radius, Shadows, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { UI_MESSAGES } from '@travel-board/shared';

export interface PickerBoard {
  id: string;
  title: string;
}

/**
 * Picks one of my boards — used by "copy day to another board"
 * (EDITOR_V2_PLAN.md Phase 4.2).
 */
export function BoardPickerModal({
  visible,
  heading,
  boards,
  emptyText,
  busyBoardId,
  onClose,
  onPick,
  loading = false,
  error,
  onRetry,
}: {
  visible: boolean;
  heading: string;
  boards: PickerBoard[];
  emptyText: string;
  /** Board currently being copied into (shows a spinner). */
  busyBoardId?: string | null;
  onClose: () => void;
  onPick: (boardId: string) => void;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.overlay} onPress={onClose}>
        <Pressable
            style={[styles.card, { backgroundColor: theme.background, paddingBottom: Math.max(insets.bottom, Spacing.three) }, Shadows.nav]}
          onPress={(event) => event.stopPropagation()}
        >
          <View style={styles.header}>
            <ThemedText type="subtitle" style={styles.title}>
              {heading}
            </ThemedText>
            <Pressable onPress={onClose} hitSlop={8} accessibilityLabel={UI_MESSAGES.COMMON.CLOSE}>
              <Ionicons name="close" size={20} color={theme.textSecondary} />
            </Pressable>
          </View>

          {loading ? <ActivityIndicator color={theme.chatAccent} style={styles.empty} /> : error ? (
            <View style={styles.empty}>
              <ThemedText type="small" accessibilityRole="alert" style={{ color: theme.danger }}>{error}</ThemedText>
              {onRetry ? <Pressable onPress={onRetry} style={styles.row}><ThemedText type="smallBold">{UI_MESSAGES.COMMON.RETRY}</ThemedText></Pressable> : null}
            </View>
          ) : boards.length === 0 ? (
            <ThemedText type="small" themeColor="textSecondary" style={styles.empty}>
              {emptyText}
            </ThemedText>
          ) : (
            <ScrollView style={styles.list} keyboardShouldPersistTaps="handled">
              {boards.map((board) => (
                <Pressable
                  key={board.id}
                  onPress={() => onPick(board.id)}
                  disabled={Boolean(busyBoardId)}
                  style={({ pressed }) => [
                    styles.row,
                    { borderColor: theme.borderSubtle },
                    pressed && { opacity: 0.7 },
                  ]}
                >
                  <Ionicons name="albums-outline" size={18} color={theme.textSecondary} />
                  <ThemedText type="smallBold" numberOfLines={1} style={styles.rowTitle}>
                    {board.title}
                  </ThemedText>
                  {busyBoardId === board.id ? (
                    <Ionicons name="ellipsis-horizontal" size={16} color={theme.textSecondary} />
                  ) : null}
                </Pressable>
              ))}
            </ScrollView>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  card: {
    borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl,
    padding: Spacing.three,
    gap: Spacing.two,
    maxHeight: '70%',
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  title: { flex: 1 },
  empty: { paddingVertical: Spacing.three },
  list: { maxHeight: 320 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingVertical: Spacing.two + Spacing.half,
  },
  rowTitle: { flex: 1 },
});
