import { Ionicons } from '@/components/ui/brand-icons';
import { useMemo } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radius, Shadows, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { expenseBreakdown, formatMoney } from '@/lib/board-display';
import type { BoardItem } from '@/lib/board-types';
import { UI_MESSAGES } from '@travel-board/shared';

/**
 * Budget breakdown of a trip (EDITOR_V2_PLAN.md Phase 4.1 — the
 * per-category breakdown next to the per-day and trip totals).
 *
 * Blocks with different currencies are never summed together: the category
 * keeps its first currency and shows the number of expenses instead.
 */
export function BudgetSheet({
  visible,
  items,
  onClose,
}: {
  visible: boolean;
  items: BoardItem[];
  onClose: () => void;
}) {
  const theme = useTheme();
  const breakdown = useMemo(() => expenseBreakdown(items), [items]);

  if (!visible || !breakdown) return null;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.overlay} onPress={onClose}>
        <Pressable
          style={[styles.sheet, { backgroundColor: theme.background }, Shadows.nav]}
          onPress={(event) => event.stopPropagation()}
        >
          <View style={styles.grabberWrap}>
            <View style={[styles.grabber, { backgroundColor: theme.borderSubtle }]} />
          </View>

          <View style={styles.header}>
            <View style={styles.headerText}>
              <ThemedText type="subtitle">{UI_MESSAGES.BOARDS.BUDGET_TITLE}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {UI_MESSAGES.BOARDS.EXPENSE_COUNT(breakdown.count)}
              </ThemedText>
            </View>
            <Pressable onPress={onClose} hitSlop={8} accessibilityLabel={UI_MESSAGES.COMMON.CLOSE}>
              <Ionicons name="close" size={20} color={theme.textSecondary} />
            </Pressable>
          </View>

          <View style={[styles.totalRow, { backgroundColor: theme.backgroundElement }]}>
            <ThemedText type="smallBold">{UI_MESSAGES.BOARDS.BUDGET_TOTAL}</ThemedText>
            <ThemedText type="smallBold" style={{ color: theme.golden }}>
              {breakdown.mixed
                ? UI_MESSAGES.BOARDS.EXPENSE_COUNT(breakdown.count)
                : formatMoney(breakdown.total, breakdown.currency)}
            </ThemedText>
          </View>

          <ScrollView style={styles.list} keyboardShouldPersistTaps="handled">
            {breakdown.categories.map((entry) => (
              <View key={entry.category || 'other'} style={styles.row}>
                <View style={styles.rowText}>
                  <ThemedText type="smallBold" numberOfLines={1}>
                    {entry.category || UI_MESSAGES.BOARDS.EXPENSE_OTHER}
                  </ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    {UI_MESSAGES.BOARDS.EXPENSE_COUNT(entry.count)}
                  </ThemedText>
                </View>
                <ThemedText type="smallBold">
                  {entry.mixed
                    ? UI_MESSAGES.BOARDS.EXPENSE_COUNT(entry.count)
                    : formatMoney(entry.total, entry.currency)}
                </ThemedText>
              </View>
            ))}
          </ScrollView>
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
  sheet: {
    borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl,
    padding: Spacing.three,
    gap: Spacing.two,
    maxHeight: '80%',
  },
  grabberWrap: { alignItems: 'center', paddingBottom: Spacing.one },
  grabber: { width: 40, height: 4, borderRadius: 2 },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.two },
  headerText: { flex: 1, gap: 2 },
  totalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  list: { maxHeight: 320 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
    paddingVertical: Spacing.two,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(128,128,128,0.25)',
  },
  rowText: { flex: 1, gap: 2 },
});
