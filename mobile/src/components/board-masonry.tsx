import { useMemo } from 'react';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { BoardCard, type BoardCardModel } from '@/components/board-card';
import { Spacing } from '@/constants/theme';

/**
 * Two-column masonry grid of board cards. Every tile goes to whichever column
 * is currently shorter, which keeps the staggered Pinterest look.
 * Shared by the Home feed and the All-boards screen (AGENTS §4: one
 * implementation, screens never re-build the grid).
 */
export function BoardMasonry({
  cards,
  leftTop,
  savedIds,
  onSave,
  onPress,
}: {
  cards: BoardCardModel[];
  /** Optional tile rendered above the left column (e.g. a promo card). */
  leftTop?: ReactNode;
  /** Ids of saved boards — renders the bookmark toggle in the active state. */
  savedIds?: Set<string>;
  onSave?: (id: string) => void;
  onPress: (id: string) => void;
}) {
  const { left, right } = useMemo(() => {
    const columns: BoardCardModel[][] = [[], []];
    const heights = [0, 0];
    for (const card of cards) {
      const target = heights[0] <= heights[1] ? 0 : 1;
      columns[target]!.push(card);
      heights[target] += 1 / (card.aspectRatio ?? 0.8) + 0.25;
    }
    return { left: columns[0]!, right: columns[1]! };
  }, [cards]);

  const renderColumn = (column: BoardCardModel[], top?: ReactNode) => (
    <View style={styles.column}>
      {top}
      {column.map((card) => (
        <BoardCard
          key={card.id}
          board={card}
          onPress={() => onPress(card.id)}
          saved={savedIds?.has(card.id) ?? false}
          onSave={onSave ? () => onSave(card.id) : undefined}
        />
      ))}
    </View>
  );

  return (
    <View style={styles.masonry}>
      {renderColumn(left, leftTop)}
      {renderColumn(right)}
    </View>
  );
}

const styles = StyleSheet.create({
  masonry: { flexDirection: 'row', gap: Spacing.two },
  column: { flex: 1, gap: Spacing.two },
});
