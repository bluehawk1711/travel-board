import { AppSheet } from '@/components/ui/app-sheet';
import { Ionicons } from '@/components/ui/brand-icons';
import { Pressable, StyleSheet, View } from 'react-native';
import { LoadingSection } from '@/components/ui/loading-section';
import { EmptySection } from '@/components/ui/empty-section';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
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

  return (
    <AppSheet visible={visible} title={heading} onClose={onClose}>
      {loading ? <LoadingSection for="boards" /> : error ? (
        <View style={styles.empty}>
          <ThemedText type="small" accessibilityRole="alert" style={{ color: theme.danger }}>{error}</ThemedText>
          {onRetry ? <Pressable onPress={onRetry} style={styles.row}><ThemedText type="smallBold">{UI_MESSAGES.COMMON.RETRY}</ThemedText></Pressable> : null}
        </View>
      ) : boards.length === 0 ? (
        <EmptySection icon="albums-outline" title={emptyText} />
      ) : (
        <View>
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
        </View>
      )}
    </AppSheet>
  );
}

const styles = StyleSheet.create({
  empty: { paddingVertical: Spacing.three },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingVertical: Spacing.two + Spacing.half,
  },
  rowTitle: { flex: 1 },
});
