import { Ionicons } from '@/components/ui/brand-icons';
import { useState } from 'react';
import { Linking, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radius, Shadows, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { BoardItem, BoardItemType } from '@/lib/board-types';
import { UI_MESSAGES } from '@travel-board/shared';

interface Day {
  id: string;
  title: string;
}

/**
 * Card overflow menu — the single home for stop actions so the card itself
 * stays tappable and draggable. Replaces the row of five 24 px buttons that
 * used to sit under every stop.
 */
export function StopActionSheet({
  visible,
  item,
  days,
  canEdit,
  canMoveUp,
  canMoveDown,
  onClose,
  onEdit,
  onMove,
  onMoveToDay,
  onDelete,
  onShowOnMap,
  onOpenPlace,
  myBoards = [],
  onSaveToBoard,
}: {
  visible: boolean;
  item: BoardItem | null;
  days: Day[];
  canEdit: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onClose: () => void;
  onEdit: (item: BoardItem) => void;
  onMove: (direction: -1 | 1) => void;
  onMoveToDay: (sectionId: string) => void;
  onDelete: (item: BoardItem) => void;
  /** Center the board map on this stop (map ↔ day navigation). */
  onShowOnMap?: (item: BoardItem) => void;
  onOpenPlace?: (placeId: string) => void;
  /** Boards the viewer can save this stop into. */
  myBoards?: { id: string; title: string }[];
  /** Copy this stop into one of my boards (features.md §4). */
  onSaveToBoard?: (item: BoardItem, boardId: string) => void;
}) {
  const theme = useTheme();
  const [choosingDay, setChoosingDay] = useState(false);
  const [choosingBoard, setChoosingBoard] = useState(false);

  // Reset the day picker when the sheet opens or targets another stop.
  // Adjusting during render keeps the reset atomic for that open.
  const openKey = visible ? (item?.id ?? null) : null;
  const [prevOpenKey, setPrevOpenKey] = useState<string | null>(null);
  if (openKey !== prevOpenKey) {
    setPrevOpenKey(openKey);
    setChoosingDay(false);
    setChoosingBoard(false);
  }

  if (!item) return null;
  const otherDays = days.filter((day) => day.id !== item.sectionId);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.overlay} onPress={onClose}>
        <Pressable
          style={[styles.sheet, { backgroundColor: theme.background }, Shadows.nav]}
          onPress={(event) => event.stopPropagation()}
        >
          <View style={styles.grabberWrap}>
            <View style={[styles.grabber, { backgroundColor: theme.borderSubtle }]} />
          </View>

          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <ThemedText type="smallBold" numberOfLines={1}>
                {item.title}
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {typeLabel(item.type)}
              </ThemedText>
            </View>
            <Pressable onPress={onClose} hitSlop={8} accessibilityLabel="Close actions">
              <Ionicons name="close" size={20} color={theme.textSecondary} />
            </Pressable>
          </View>

          {choosingBoard ? (
            <View style={styles.dayList}>
              <ThemedText type="small" themeColor="textSecondary" style={styles.listLabel}>
                {UI_MESSAGES.BOARDS.CHOOSE_BOARD}
              </ThemedText>
              {myBoards.length === 0 ? (
                <ThemedText type="small" themeColor="textSecondary" style={styles.empty}>
                  {UI_MESSAGES.BOARDS.NO_MY_BOARDS}
                </ThemedText>
              ) : (
                <ScrollView style={styles.dayScroll} keyboardShouldPersistTaps="handled">
                  {myBoards.map((board) => (
                    <Pressable
                      key={board.id}
                      onPress={() => {
                        onSaveToBoard?.(item, board.id);
                        onClose();
                      }}
                      style={[styles.dayRow, { borderColor: theme.borderSubtle }]}
                    >
                      <View style={[styles.dayIndex, { backgroundColor: theme.primaryContainer }]}>
                        <Ionicons name="grid-outline" size={14} color={theme.primaryDark} />
                      </View>
                      <ThemedText type="smallBold" numberOfLines={1} style={{ flex: 1 }}>
                        {board.title}
                      </ThemedText>
                      <Ionicons name="arrow-forward" size={15} color={theme.textSecondary} />
                    </Pressable>
                  ))}
                </ScrollView>
              )}
              <Pressable onPress={() => setChoosingBoard(false)} style={styles.backRow}>
                <ThemedText type="small" themeColor="textSecondary">
                  {UI_MESSAGES.COMMON.CANCEL}
                </ThemedText>
              </Pressable>
            </View>
          ) : choosingDay ? (
            <View style={styles.dayList}>
              <ThemedText type="small" themeColor="textSecondary" style={styles.listLabel}>
                Move to day
              </ThemedText>
              {otherDays.length === 0 ? (
                <ThemedText type="small" themeColor="textSecondary" style={styles.empty}>
                  This board has only one day.
                </ThemedText>
              ) : (
                <ScrollView style={styles.dayScroll} keyboardShouldPersistTaps="handled">
                  {otherDays.map((day, index) => (
                    <Pressable
                      key={day.id}
                      onPress={() => {
                        onMoveToDay(day.id);
                        onClose();
                      }}
                      style={[styles.dayRow, { borderColor: theme.borderSubtle }]}
                    >
                      <View style={[styles.dayIndex, { backgroundColor: theme.primaryContainer }]}>
                        <ThemedText style={[styles.dayIndexText, { color: theme.primaryDark }]}>
                          {index + 1}
                        </ThemedText>
                      </View>
                      <ThemedText type="smallBold" numberOfLines={1} style={{ flex: 1 }}>
                        {day.title}
                      </ThemedText>
                      <Ionicons name="arrow-forward" size={15} color={theme.textSecondary} />
                    </Pressable>
                  ))}
                </ScrollView>
              )}
              <Pressable onPress={() => setChoosingDay(false)} style={styles.backRow}>
                <ThemedText type="small" themeColor="textSecondary">
                  Back
                </ThemedText>
              </Pressable>
            </View>
          ) : (
            <View style={styles.actions}>
              {canEdit ? (
                <>
                  <Action
                    icon="create-outline"
                    label="Edit stop"
                    onPress={() => {
                      onEdit(item);
                      onClose();
                    }}
                  />
                  <Action
                    icon="swap-vertical-outline"
                    label="Move to another day"
                    disabled={otherDays.length === 0}
                    onPress={() => setChoosingDay(true)}
                  />
                  <Action
                    icon="chevron-up"
                    label="Move up"
                    disabled={!canMoveUp}
                    onPress={() => {
                      onMove(-1);
                      onClose();
                    }}
                  />
                  <Action
                    icon="chevron-down"
                    label="Move down"
                    disabled={!canMoveDown}
                    onPress={() => {
                      onMove(1);
                      onClose();
                    }}
                  />
                </>
              ) : null}
              {onSaveToBoard ? (
                <Action
                  icon="bookmark-outline"
                  label={UI_MESSAGES.BOARDS.SAVE_STOP_TO_BOARD}
                  onPress={() => setChoosingBoard(true)}
                />
              ) : null}
              {item.placeId && onOpenPlace ? (
                <Action icon="location-outline" label="Place details and weather" onPress={() => { onOpenPlace(item.placeId!); onClose(); }} />
              ) : null}
              {item.lat != null && item.lng != null ? (
                <>
                  {onShowOnMap ? (
                    <Action
                      icon="map-outline"
                      label="Show on board map"
                      onPress={() => {
                        onShowOnMap(item);
                        onClose();
                      }}
                    />
                  ) : null}
                  <Action
                    icon="navigate-outline"
                    label="Open in Maps"
                    onPress={() => {
                      void Linking.openURL(
                        `https://www.google.com/maps/search/?api=1&query=${item.lat},${item.lng}`,
                      );
                      onClose();
                    }}
                  />
                </>
              ) : null}
              {canEdit ? (
                <Action
                  icon="trash-outline"
                  label="Delete stop"
                  danger
                  onPress={() => {
                    onClose();
                    onDelete(item);
                  }}
                />
              ) : null}
            </View>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function Action({
  icon,
  label,
  onPress,
  disabled = false,
  danger = false,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  danger?: boolean;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.actionRow,
        { borderColor: theme.borderSubtle },
        (pressed || disabled) && { opacity: disabled ? 0.4 : 0.7 },
      ]}
    >
      <Ionicons name={icon} size={18} color={danger ? theme.danger : theme.text} />
      <ThemedText type="smallBold" style={{ color: danger ? theme.danger : theme.text }}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

function typeLabel(type: BoardItemType): string {
  switch (type) {
    case 'PLACE':
      return 'Place';
    case 'RESTAURANT':
      return 'Dining';
    case 'HOTEL':
      return 'Stay';
    case 'ACTIVITY':
      return 'Activity';
    case 'NOTE':
      return 'Note';
    case 'LINK':
      return 'Link';
    default:
      return 'Photo';
  }
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  sheet: {
    borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl,
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.five,
    maxHeight: '80%',
  },
  grabberWrap: { alignItems: 'center', paddingVertical: Spacing.two },
  grabber: { width: 40, height: 4, borderRadius: 2 },
  header: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingBottom: Spacing.two },
  actions: { gap: 0 },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingVertical: Spacing.three,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  dayList: { gap: Spacing.two, paddingTop: Spacing.one },
  listLabel: { fontWeight: '700', letterSpacing: 0.3 },
  empty: { paddingVertical: Spacing.three },
  dayScroll: { maxHeight: 260 },
  dayRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingVertical: Spacing.two + Spacing.half,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  dayIndex: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  dayIndexText: { fontSize: 11, fontWeight: '800' },
  backRow: { alignItems: 'center', paddingVertical: Spacing.two },
});
