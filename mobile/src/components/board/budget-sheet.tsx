import { AppSheet } from '@/components/ui/app-sheet';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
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
    <AppSheet visible={visible} title={UI_MESSAGES.BOARDS.BUDGET_TITLE} onClose={onClose}>
      <ThemedText type="small" themeColor="textSecondary">{UI_MESSAGES.BOARDS.EXPENSE_COUNT(breakdown.count)}</ThemedText>
      <View style={[styles.totalRow, { backgroundColor: theme.backgroundElement }]}>
        <ThemedText type="smallBold">{UI_MESSAGES.BOARDS.BUDGET_TOTAL}</ThemedText>
        <ThemedText type="smallBold" style={{ color: theme.golden }}>
          {breakdown.mixed
            ? UI_MESSAGES.BOARDS.EXPENSE_COUNT(breakdown.count)
            : formatMoney(breakdown.total, breakdown.currency)}
        </ThemedText>
      </View>

      <View>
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
      </View>
    </AppSheet>
  );
}

const styles = StyleSheet.create({
  totalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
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
