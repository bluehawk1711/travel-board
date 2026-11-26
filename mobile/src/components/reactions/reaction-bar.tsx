import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';

import { ReactorsSheet } from '@/components/reactions/reactors-sheet';
import { ThemedText } from '@/components/themed-text';
import { Radius, Shadows, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { EMPTY_REACTIONS } from '@/hooks/use-reactions';
import { track } from '@/lib/analytics';
import type { ReactionSummary, ReactionTarget } from '@/lib/types';

/** Six quick reactions — one row in the picker, no keyboard needed. */
export const QUICK_EMOJIS = ['❤️', '🔥', '👏', '😍', '😂', '🎉'] as const;

/**
 * Emoji reactions for one target. Purely presentational: the parent owns the
 * batch query and the optimistic toggle (`useReactionsMap` +
 * `useToggleReaction`), so a list of 50 messages still makes one request.
 */
export function ReactionBar({
  summary,
  onReact,
  compact = false,
  targetType,
  targetId,
}: {
  summary?: ReactionSummary;
  onReact: (emoji: string) => void;
  compact?: boolean;
  /** When present, long-pressing a count chip lists who reacted. */
  targetType?: ReactionTarget;
  targetId?: string | null;
}) {
  const theme = useTheme();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [reactorsOpen, setReactorsOpen] = useState(false);
  const data = summary ?? EMPTY_REACTIONS;
  const hasReactions = data.counts.length > 0;
  const canShowReactors = Boolean(targetType && targetId);

  /** Every reaction tap is one analytics event (EDITOR_V2_PLAN.md Phase 5). */
  const react = (emoji: string) => {
    track('clickReactionButton', { targetType, targetId: targetId ?? undefined });
    onReact(emoji);
  };

  if (!hasReactions && compact) {
    return (
      <Pressable
        onPress={() => setPickerOpen(true)}
        hitSlop={6}
        accessibilityLabel="Add reaction"
        style={styles.compactAdd}
      >
        <Ionicons name="happy-outline" size={14} color={theme.textSecondary} />
      </Pressable>
    );
  }

  return (
    <View style={styles.row}>
      {data.counts.slice(0, 4).map(({ emoji, count }) => {
        const mine = data.mine.includes(emoji);
        return (
          <Pressable
            key={emoji}
            onPress={() => react(emoji)}
            onLongPress={() => canShowReactors && setReactorsOpen(true)}
            delayLongPress={280}
            accessibilityHint="Long press to see who reacted"
            style={[
              styles.chip,
              {
                backgroundColor: mine ? theme.primaryContainer : theme.backgroundElement,
                borderColor: mine ? theme.primary : 'transparent',
              },
            ]}
          >
            <ThemedText style={styles.emoji}>{emoji}</ThemedText>
            <ThemedText
              style={[styles.count, { color: mine ? theme.primaryDark : theme.textSecondary }]}
            >
              {count}
            </ThemedText>
          </Pressable>
        );
      })}
      <Pressable
        onPress={() => setPickerOpen(true)}
        hitSlop={6}
        accessibilityLabel="Add reaction"
        style={[styles.addBtn, { backgroundColor: theme.backgroundElement }]}
      >
        <Ionicons name="happy-outline" size={14} color={theme.textSecondary} />
      </Pressable>

      {targetType && targetId ? (
        <ReactorsSheet
          visible={reactorsOpen}
          targetType={targetType}
          targetId={targetId}
          onClose={() => setReactorsOpen(false)}
        />
      ) : null}

      <Modal visible={pickerOpen} transparent animationType="fade" onRequestClose={() => setPickerOpen(false)}>
        <Pressable style={styles.overlay} onPress={() => setPickerOpen(false)}>
          <Pressable
            style={[styles.picker, { backgroundColor: theme.background }, Shadows.nav]}
            onPress={(event) => event.stopPropagation()}
          >
            <ThemedText type="smallBold" themeColor="textSecondary" style={styles.pickerTitle}>
              React
            </ThemedText>
            <View style={styles.pickerRow}>
              {QUICK_EMOJIS.map((emoji) => (
                <Pressable
                  key={emoji}
                  onPress={() => {
                    react(emoji);
                    setPickerOpen(false);
                  }}
                  style={[
                    styles.pickerEmoji,
                    data.mine.includes(emoji) && {
                      backgroundColor: theme.primaryContainer,
                    },
                  ]}
                >
                  <ThemedText style={styles.pickerEmojiText}>{emoji}</ThemedText>
                </Pressable>
              ))}
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one, flexWrap: 'wrap' },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: Spacing.one + Spacing.half,
    paddingVertical: 2,
    borderRadius: Radius.full,
    borderWidth: 1,
  },
  emoji: { fontSize: 12 },
  count: { fontSize: 11, fontWeight: '700' },
  addBtn: {
    width: 24,
    height: 24,
    borderRadius: Radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compactAdd: { padding: 2, alignSelf: 'flex-start' },
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.four,
  },
  picker: {
    borderRadius: Radius.xl,
    padding: Spacing.three,
    gap: Spacing.two,
    minWidth: 260,
  },
  pickerTitle: { fontWeight: '700', letterSpacing: 0.3 },
  pickerRow: { flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.one },
  pickerEmoji: {
    paddingHorizontal: Spacing.one,
    paddingVertical: Spacing.one,
    borderRadius: Radius.md,
  },
  pickerEmojiText: { fontSize: 26 },
});
