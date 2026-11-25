import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radius, Shadows, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { UI_MESSAGES } from '@travel-board/shared';

/**
 * Selection bar for bulk stop operations (EDITOR_V2_PLAN.md Phase 4.4 —
 * "move/copy/delete N stops"). It owns the day picker so the board screen
 * only has to hand over the selected ids and the day list.
 */
export function StopSelectionBar({
  count,
  days,
  onMove,
  onCopy,
  onDelete,
  onCancel,
}: {
  /** How many stops are selected. */
  count: number;
  /** Days of the board — the destination picker lists these. */
  days: { id: string; title: string }[];
  /** Move every selected stop into a day. */
  onMove: (sectionId: string) => void;
  /** Copy every selected stop into a day. */
  onCopy: (sectionId: string) => void;
  /** Delete every selected stop. */
  onDelete: () => void;
  onCancel: () => void;
}) {
  const theme = useTheme();
  const [picker, setPicker] = useState<'move' | 'copy' | null>(null);

  return (
    <>
      <View
        style={[
          styles.bar,
          {
            backgroundColor: theme.surfaceCard,
            borderColor: theme.borderSubtle,
          },
          Shadows.nav,
        ]}
      >
        <View style={styles.countWrap}>
          <ThemedText type="smallBold">
            {UI_MESSAGES.BOARDS.SELECTION_COUNT(count)}
          </ThemedText>
        </View>
        <Pressable
          onPress={() => setPicker('move')}
          style={({ pressed }) => [
            styles.action,
            { backgroundColor: theme.backgroundElement },
            pressed && styles.pressed,
          ]}
        >
          <Ionicons name="swap-horizontal-outline" size={16} color={theme.text} />
          <ThemedText type="smallBold">{UI_MESSAGES.BOARDS.MOVE_TO_DAY}</ThemedText>
        </Pressable>
        <Pressable
          onPress={() => setPicker('copy')}
          style={({ pressed }) => [
            styles.action,
            { backgroundColor: theme.backgroundElement },
            pressed && styles.pressed,
          ]}
        >
          <Ionicons name="copy-outline" size={16} color={theme.text} />
          <ThemedText type="smallBold">{UI_MESSAGES.BOARDS.COPY_TO_DAY}</ThemedText>
        </Pressable>
        <Pressable
          onPress={onDelete}
          style={({ pressed }) => [
            styles.action,
            { backgroundColor: theme.backgroundElement },
            pressed && styles.pressed,
          ]}
        >
          <Ionicons name="trash-outline" size={16} color={theme.danger} />
          <ThemedText type="smallBold" style={{ color: theme.danger }}>
            {UI_MESSAGES.BOARDS.DELETE_SELECTED}
          </ThemedText>
        </Pressable>
        <Pressable
          onPress={onCancel}
          hitSlop={8}
          accessibilityLabel={UI_MESSAGES.COMMON.CANCEL}
          style={({ pressed }) => [styles.close, pressed && styles.pressed]}
        >
          <Ionicons name="close" size={18} color={theme.textSecondary} />
        </Pressable>
      </View>

      <Modal
        visible={picker !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setPicker(null)}
      >
        <Pressable style={styles.overlay} onPress={() => setPicker(null)}>
          <Pressable
            style={[styles.sheet, { backgroundColor: theme.background }, Shadows.nav]}
            onPress={(event) => event.stopPropagation()}
          >
            <ThemedText type="subtitle">
              {UI_MESSAGES.BOARDS.SELECT_DAY_TITLE}
            </ThemedText>
            <ScrollView style={styles.days}>
              {days.map((day) => (
                <Pressable
                  key={day.id}
                  onPress={() => {
                    const mode = picker;
                    setPicker(null);
                    if (mode === 'move') onMove(day.id);
                    else if (mode === 'copy') onCopy(day.id);
                  }}
                  style={({ pressed }) => [
                    styles.dayRow,
                    { borderColor: theme.borderSubtle },
                    pressed && styles.pressed,
                  ]}
                >
                  <Ionicons name="calendar-outline" size={16} color={theme.textSecondary} />
                  <ThemedText type="smallBold">{day.title}</ThemedText>
                </Pressable>
              ))}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: Spacing.three,
    right: Spacing.three,
    bottom: Spacing.four,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one + Spacing.half,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: Radius.lg,
    borderWidth: 1,
  },
  countWrap: { paddingRight: Spacing.one },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.two,
    borderRadius: Radius.md,
  },
  close: { padding: Spacing.one },
  pressed: { opacity: 0.65 },
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.35)',
    justifyContent: 'flex-end',
    padding: Spacing.three,
  },
  sheet: {
    borderRadius: Radius.xl,
    padding: Spacing.four,
    gap: Spacing.three,
    maxHeight: '70%',
  },
  days: { maxHeight: 320 },
  dayRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingVertical: Spacing.three,
  },
});
