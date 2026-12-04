import { Ionicons } from '@/components/ui/brand-icons';
import { Image } from 'expo-image';
import { useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';

import { ReactionBar } from '@/components/reactions/reaction-bar';
import { ThemedText } from '@/components/themed-text';
import { Radius, Shadows, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import {
  formatClock,
  formatMoney,
  formatTime,
  mapsUrl,
  TYPE_META,
  typeTone,
} from '@/lib/board-display';
import { itemMetadata, type BoardItem } from '@/lib/board-types';
import type { ReactionSummary } from '@/lib/types';

/**
 * One stop on the itinerary timeline.
 *
 * The whole card is the drag handle (long-press), which is the fix for the
 * old 24 px handle that the scroll container used to swallow. Presentation
 * only — edits go through the action sheet (`StopActionSheet`).
 */
export function StopCard({
  item,
  isLast,
  canEdit,
  drag,
  isActive = false,
  onActions,
  reactions,
  onReact,
  onToggleCheck,
  selected = false,
  onSelect,
}: {
  item: BoardItem;
  isLast: boolean;
  canEdit: boolean;
  /** Long-press drag callback from DraggableFlatList (editors only). */
  drag?: () => void;
  isActive?: boolean;
  onActions: (item: BoardItem) => void;
  reactions?: ReactionSummary;
  onReact?: (emoji: string) => void;
  /** Checklist rows are toggled in place (editors only). */
  onToggleCheck?: (item: BoardItem, entryId: string) => void;
  /** Multi-select mode: the card is picked instead of dragged. */
  selected?: boolean;
  /** Present while multi-select is on — tapping the card toggles it. */
  onSelect?: (item: BoardItem) => void;
}) {
  const theme = useTheme();
  const [pressing, setPressing] = useState(false);
  const meta = TYPE_META[item.type] ?? TYPE_META.PLACE;
  const tone = typeTone(item.type, theme);
  const time = formatClock(item.startTime) ?? (item.date?.includes('T') ? formatTime(item.date) : null);
  const hasCoords = item.lat != null && item.lng != null;
  const reservation = itemMetadata(item, 'RESERVATION');
  const expense = itemMetadata(item, 'EXPENSE');
  const checklist = itemMetadata(item, 'CHECKLIST');
  const doneCount = checklist?.items.filter((entry) => entry.done).length ?? 0;

  return (
    <View style={styles.row}>
      {/* Time rail */}
      <View style={styles.timeCol}>
        <View style={[styles.dot, { backgroundColor: theme.primary, borderColor: theme.background }]} />
        {!isLast ? <View style={[styles.line, { backgroundColor: theme.borderSubtle }]} /> : null}
      </View>

      <Pressable
        onLongPress={canEdit && !onSelect ? drag : undefined}
        delayLongPress={220}
        onPress={onSelect ? () => onSelect(item) : undefined}
        onPressIn={() => setPressing(true)}
        onPressOut={() => setPressing(false)}
        disabled={!canEdit && !onSelect}
        accessibilityRole="button"
        accessibilityState={onSelect ? { selected } : undefined}
        accessibilityLabel={`${item.title}. ${onSelect ? 'Select stop.' : 'Long press to reorder.'}`}
        accessibilityHint={canEdit && !onSelect ? 'Long press, then drag to another day' : undefined}
        style={[
          styles.card,
          {
            backgroundColor: theme.surfaceCard,
            borderColor: selected ? theme.primary : theme.borderSubtle,
          },
          (pressing || isActive) && { ...Shadows.card, transform: [{ scale: 1.01 }] },
          isActive && { opacity: 0.92 },
        ]}
      >
        {selected ? (
          <View style={[styles.selectedFlag, { backgroundColor: theme.primary }]}>
            <Ionicons name="checkmark" size={12} color={theme.onPrimary} />
          </View>
        ) : null}
        <View style={styles.topRow}>
          <View style={[styles.typeBadge, { backgroundColor: tone.bg }]}>
            <Ionicons name={meta.icon} size={11} color={tone.fg} />
            <ThemedText style={[styles.badgeText, { color: tone.fg }]}>{meta.label}</ThemedText>
          </View>
          <View style={styles.topRight}>
            {time ? (
              <View style={[styles.timePill, { backgroundColor: theme.backgroundElement }]}>
                <Ionicons name="time-outline" size={11} color={theme.textSecondary} />
                <ThemedText style={[styles.badgeText, { color: theme.textSecondary }]}>{time}</ThemedText>
              </View>
            ) : null}
            {canEdit ? (
              <Pressable
                onPress={() => onActions(item)}
                hitSlop={8}
                accessibilityLabel={`Actions for ${item.title}`}
                style={[styles.actionBtn, { backgroundColor: theme.backgroundElement }]}
              >
                <Ionicons name="ellipsis-horizontal" size={15} color={theme.textSecondary} />
              </Pressable>
            ) : null}
          </View>
        </View>

        <View style={styles.body}>
          {item.imageUrl ? (
            <Image
              source={{ uri: item.imageUrl }}
              style={[styles.thumb, { backgroundColor: theme.backgroundElement }]}
              contentFit="cover"
              transition={120}
            />
          ) : null}
          <View style={styles.bodyText}>
            <ThemedText type="smallBold" style={styles.title}>
              {item.title}
            </ThemedText>
            {item.description ? (
              <ThemedText type="small" themeColor="textSecondary" style={styles.description}>
                {item.description}
              </ThemedText>
            ) : null}

            {reservation &&
            (reservation.provider ||
              reservation.confirmation ||
              reservation.from ||
              reservation.to) ? (
              <View style={styles.blockRow}>
                <Ionicons name="airplane-outline" size={13} color={theme.info} />
                <ThemedText type="small" style={styles.blockText} numberOfLines={1}>
                  {[reservation.from, reservation.to]
                    .filter(Boolean)
                    .join(' → ') || reservation.provider}
                  {reservation.confirmation
                    ? ` · ${reservation.confirmation}`
                    : ''}
                </ThemedText>
              </View>
            ) : null}

            {expense && expense.amount != null ? (
              <View style={styles.blockRow}>
                <Ionicons name="cash-outline" size={13} color={theme.golden} />
                <ThemedText type="smallBold" style={{ color: theme.golden }}>
                  {formatMoney(expense.amount, expense.currency)}
                </ThemedText>
                {expense.category ? (
                  <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                    · {expense.category}
                  </ThemedText>
                ) : null}
              </View>
            ) : null}

            {checklist && checklist.items.length > 0 ? (
              <View style={styles.checkList}>
                <View style={styles.checkHead}>
                  <ThemedText type="small" themeColor="textSecondary" style={{ fontSize: 11 }}>
                    {doneCount}/{checklist.items.length} done
                  </ThemedText>
                  <View style={[styles.checkTrack, { backgroundColor: theme.backgroundElement }]}>
                    <View
                      style={[
                        styles.checkFill,
                        {
                          backgroundColor: theme.primary,
                          width: `${Math.round((doneCount / checklist.items.length) * 100)}%`,
                        },
                      ]}
                    />
                  </View>
                </View>
                {checklist.items.map((entry) => (
                  <Pressable
                    key={entry.id}
                    disabled={!canEdit || !onToggleCheck}
                    onPress={() => onToggleCheck?.(item, entry.id)}
                    hitSlop={4}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: entry.done }}
                    style={styles.checkItem}
                  >
                    <Ionicons
                      name={entry.done ? 'checkbox' : 'square-outline'}
                      size={16}
                      color={entry.done ? theme.primary : theme.textSecondary}
                    />
                    <ThemedText
                      type="small"
                      themeColor={entry.done ? 'textSecondary' : 'text'}
                      style={[styles.checkText, entry.done && styles.checkDone]}
                    >
                      {entry.text}
                    </ThemedText>
                  </Pressable>
                ))}
              </View>
            ) : null}
          </View>
        </View>

        {onReact ? (
          <View style={styles.reactionRow}>
            <ReactionBar
              summary={reactions}
              onReact={onReact}
              targetType="ITEM"
              targetId={item.id}
            />
          </View>
        ) : null}

        {item.url || hasCoords ? (
          <View style={styles.chipRow}>
            {item.url ? (
              <Pressable
                onPress={() => void Linking.openURL(item.url!)}
                style={[styles.chip, { backgroundColor: theme.backgroundElement }]}
              >
                <Ionicons name="open-outline" size={13} color={theme.text} />
                <ThemedText type="small" numberOfLines={1} style={styles.chipText}>
                  Open link
                </ThemedText>
              </Pressable>
            ) : null}
            {hasCoords ? (
              <Pressable
                onPress={() => void Linking.openURL(mapsUrl(item.lat!, item.lng!))}
                style={[styles.chip, { backgroundColor: theme.backgroundElement }]}
              >
                <Ionicons name="navigate-outline" size={13} color={theme.info} />
                <ThemedText type="small" style={[styles.chipText, { color: theme.info }]}>
                  Map
                </ThemedText>
              </Pressable>
            ) : null}
          </View>
        ) : null}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: Spacing.two },
  timeCol: { width: 20, alignItems: 'center', paddingTop: Spacing.two + Spacing.one },
  dot: { width: 10, height: 10, borderRadius: 5, borderWidth: 2 },
  line: { width: 2, flex: 1, marginTop: 2, borderRadius: 1 },
  card: {
    flex: 1,
    marginBottom: Spacing.three,
    borderRadius: Radius.lg,
    borderWidth: 1,
    padding: Spacing.two + Spacing.half,
    gap: Spacing.one + Spacing.half,
  },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  selectedFlag: {
    position: 'absolute',
    top: -Spacing.one,
    right: -Spacing.one,
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topRight: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  typeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: Spacing.two,
    paddingVertical: 3,
    borderRadius: Radius.full,
  },
  badgeText: { fontSize: 11, fontWeight: '800', letterSpacing: 0.2 },
  timePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: Spacing.two,
    paddingVertical: 3,
    borderRadius: Radius.full,
  },
  actionBtn: { width: 28, height: 28, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  body: { flexDirection: 'row', gap: Spacing.two },
  thumb: { width: 62, height: 62, borderRadius: Radius.md },
  bodyText: { flex: 1, gap: 2 },
  title: { fontSize: 15, lineHeight: 20, fontWeight: '700' },
  description: { lineHeight: 18 },
  chipRow: { flexDirection: 'row', gap: Spacing.one + Spacing.half, flexWrap: 'wrap' },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    paddingHorizontal: Spacing.two + Spacing.half,
    paddingVertical: Spacing.one,
    borderRadius: Radius.full,
  },
  chipText: { fontSize: 12, fontWeight: '600' },
  reactionRow: { marginTop: 2 },
  blockRow: { flexDirection: 'row', alignItems: 'center', gap: 5, flexWrap: 'wrap' },
  blockText: { flexShrink: 1 },
  checkList: { gap: 4, marginTop: 2 },
  checkHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one + Spacing.half },
  checkTrack: { flex: 1, height: 4, borderRadius: 2, overflow: 'hidden' },
  checkFill: { height: 4, borderRadius: 2 },
  checkItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  checkText: { flex: 1, fontSize: 13 },
  checkDone: { textDecorationLine: 'line-through' },
});
