import { Ionicons } from '@/components/ui/brand-icons';
import { useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { MaxContentWidth, Radius, Shadows, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { UI_MESSAGES } from '@travel-board/shared';

/**
 * Selection bar for bulk stop operations (EDITOR_V2_PLAN.md Phase 4.4 —
 * "move/copy/delete N stops"). It owns the day picker so the board screen
 * only has to hand over the selected ids and the day list.
 */
export function StopSelectionBar({
  count,
  busy,
  days,
  onMove,
  onCopy,
  onDelete,
  onCancel,
}: {
  /** How many stops are selected. */
  count: number;
  busy: boolean;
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
  const { bottom } = useSafeAreaInsets();
  const [picker, setPicker] = useState<'move' | 'copy' | null>(null);
  const disabled = count === 0 || busy;

  return (
    <>
      <View
        style={[
          styles.bar,
          {
            backgroundColor: theme.surfaceCard,
            borderColor: theme.borderSubtle,
            bottom: bottom + Spacing.two,
          },
          Shadows.nav,
        ]}
      >
        <View style={styles.summary}>
          <ThemedText type="smallBold" accessibilityLiveRegion="polite">
            {UI_MESSAGES.BOARDS.SELECTION_COUNT(count)}
          </ThemedText>
          <Pressable
            onPress={onCancel}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel={UI_MESSAGES.COMMON.CANCEL}
            style={({ pressed }) => [styles.close, pressed && styles.pressed]}
          >
            <Ionicons name="close" size={20} color={theme.textSecondary} />
          </Pressable>
        </View>
        <View style={styles.actions}>
          <Pressable
            onPress={() => setPicker('move')}
            disabled={disabled}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.action,
              { backgroundColor: theme.backgroundElement },
              disabled && styles.disabled,
              pressed && styles.pressed,
            ]}
          >
            <Ionicons name="swap-horizontal-outline" size={16} color={theme.text} />
            <ThemedText type="smallBold">{UI_MESSAGES.BOARDS.MOVE_TO_DAY}</ThemedText>
          </Pressable>
          <Pressable
            onPress={() => setPicker('copy')}
            disabled={disabled}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.action,
              { backgroundColor: theme.backgroundElement },
              disabled && styles.disabled,
              pressed && styles.pressed,
            ]}
          >
            <Ionicons name="copy-outline" size={16} color={theme.text} />
            <ThemedText type="smallBold">{UI_MESSAGES.BOARDS.COPY_TO_DAY}</ThemedText>
          </Pressable>
          <Pressable
            onPress={onDelete}
            disabled={disabled}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.action,
              { backgroundColor: theme.backgroundElement },
              disabled && styles.disabled,
              pressed && styles.pressed,
            ]}
          >
            <Ionicons name="trash-outline" size={16} color={theme.danger} />
            <ThemedText type="smallBold" style={{ color: theme.danger }}>
              {UI_MESSAGES.BOARDS.DELETE_SELECTED}
            </ThemedText>
          </Pressable>
        </View>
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
    width: '94%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    gap: Spacing.one,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: Radius.lg,
    borderWidth: 1,
  },
  summary: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.one },
  action: {
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.one,
    paddingHorizontal: Spacing.two,
    minHeight: 44,
    borderRadius: Radius.md,
  },
  close: { width: 44, height: 36, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.65 },
  disabled: { opacity: 0.45 },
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
