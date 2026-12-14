import { Ionicons } from '@/components/ui/brand-icons';
import { useEffect, useState } from 'react';
import { Animated, Modal, Pressable, ScrollView, StyleSheet, View, useAnimatedValue } from 'react-native';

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
  hideAddButton = false,
  pickerVisible,
  onPickerClose,
  inlinePicker = false,
}: {
  summary?: ReactionSummary;
  onReact: (emoji: string) => void;
  compact?: boolean;
  /** When present, long-pressing a count chip lists who reacted. */
  targetType?: ReactionTarget;
  targetId?: string | null;
  /** Chat bubbles open the picker on long press without an extra toolbar. */
  hideAddButton?: boolean;
  pickerVisible?: boolean;
  onPickerClose?: () => void;
  /** Message reactions sit in the conversation flow without a backdrop. */
  inlinePicker?: boolean;
}) {
  const theme = useTheme();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [reactorsOpen, setReactorsOpen] = useState(false);
  const pickerProgress = useAnimatedValue(0);
  const data = summary ?? EMPTY_REACTIONS;
  const hasReactions = data.counts.length > 0;
  const canShowReactors = Boolean(targetType && targetId);
  const isPickerVisible = pickerVisible ?? pickerOpen;
  useEffect(() => {
    Animated.spring(pickerProgress, {
      toValue: isPickerVisible ? 1 : 0,
      useNativeDriver: true,
      damping: 17,
      stiffness: 240,
      mass: 0.7,
    }).start();
  }, [isPickerVisible, pickerProgress]);
  const closePicker = () => {
    setPickerOpen(false);
    onPickerClose?.();
  };

  /** Every reaction tap is one analytics event (EDITOR_V2_PLAN.md Phase 5). */
  const react = (emoji: string) => {
    track('clickReactionButton', {
      targetType,
      targetId: targetId ?? undefined,
    });
    onReact(emoji);
  };

  return (
    <View style={inlinePicker ? styles.inlineContainer : undefined}>
      <View style={styles.row}>
        {data.counts.slice(0, 4).map(({ emoji, count }) => {
          const mine = data.mine.includes(emoji);
          return (
            <ReactionChip
              key={emoji}
              emoji={emoji}
              count={count}
              mine={mine}
              backgroundColor={mine ? theme.primaryContainer : theme.backgroundElement}
              textColor={mine ? theme.primaryDark : theme.textSecondary}
              onPress={() => react(emoji)}
              onLongPress={() => canShowReactors && setReactorsOpen(true)}
            />
          );
        })}
        {!hideAddButton ? (
          <Pressable
            onPress={() => setPickerOpen(true)}
            hitSlop={6}
            accessibilityLabel="Add reaction"
            style={
              compact && !hasReactions
                ? styles.compactAdd
                : [styles.addBtn, { backgroundColor: theme.backgroundElement }]
            }
          >
            <Ionicons
              name="happy-outline"
              size={14}
              color={theme.textSecondary}
            />
          </Pressable>
        ) : null}
      </View>

      {targetType && targetId ? (
        <ReactorsSheet
          visible={reactorsOpen}
          targetType={targetType}
          targetId={targetId}
          onClose={() => setReactorsOpen(false)}
        />
      ) : null}

      {inlinePicker ? (
        isPickerVisible ? (
          <Animated.View
            style={[
              styles.inlinePicker,
              {
                backgroundColor: theme.chatSurface,
                borderColor: theme.chatBorder,
                opacity: pickerProgress,
                transform: [{ scale: pickerProgress.interpolate({ inputRange: [0, 1], outputRange: [0.88, 1] }) }],
              },
            ]}
          >
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              {QUICK_EMOJIS.map((emoji) => (
                <Pressable
                  key={emoji}
                  accessibilityRole="button"
                  accessibilityLabel={`React ${emoji}`}
                  accessibilityState={{ selected: data.mine.includes(emoji) }}
                  onPress={() => {
                    react(emoji);
                    closePicker();
                  }}
                  style={({ pressed }) => [
                    styles.inlineEmoji,
                    (data.mine.includes(emoji) || pressed) && {
                      backgroundColor: theme.chatOutgoing,
                    },
                  ]}
                >
                  <ThemedText style={styles.inlineEmojiText}>
                    {emoji}
                  </ThemedText>
                </Pressable>
              ))}
            </ScrollView>
          </Animated.View>
        ) : null
      ) : (
        <Modal
          visible={pickerVisible ?? pickerOpen}
          transparent
          animationType="fade"
          onRequestClose={closePicker}
        >
          <Pressable style={styles.overlay} onPress={closePicker}>
            <Pressable
              style={[
                styles.picker,
                { backgroundColor: theme.background },
                Shadows.nav,
              ]}
              onPress={(event) => event.stopPropagation()}
            >
              <ThemedText
                type="smallBold"
                themeColor="textSecondary"
                style={styles.pickerTitle}
              >
                React
              </ThemedText>
              <View style={styles.pickerRow}>
                {QUICK_EMOJIS.map((emoji) => (
                  <Pressable
                    key={emoji}
                    onPress={() => {
                      react(emoji);
                      closePicker();
                    }}
                    style={[
                      styles.pickerEmoji,
                      data.mine.includes(emoji) && {
                        backgroundColor: theme.primaryContainer,
                      },
                    ]}
                  >
                    <ThemedText style={styles.pickerEmojiText}>
                      {emoji}
                    </ThemedText>
                  </Pressable>
                ))}
              </View>
            </Pressable>
          </Pressable>
        </Modal>
      )}
    </View>
  );
}

function ReactionChip({ emoji, count, mine, backgroundColor, textColor, onPress, onLongPress }: {
  emoji: string;
  count: number;
  mine: boolean;
  backgroundColor: string;
  textColor: string;
  onPress: () => void;
  onLongPress: () => void;
}) {
  const theme = useTheme();
  const scale = useAnimatedValue(0.82);
  useEffect(() => {
    Animated.spring(scale, { toValue: 1, useNativeDriver: true, damping: 14, stiffness: 260, mass: 0.6 }).start();
  }, [count, scale]);
  return <Animated.View style={{ transform: [{ scale }] }}>
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={280}
      accessibilityHint="Long press to see who reacted"
      style={({ pressed }) => [styles.chip, { backgroundColor, borderColor: mine ? theme.primary : 'transparent', transform: [{ scale: pressed ? 0.94 : 1 }] }]}
    >
      <ThemedText style={styles.emoji}>{emoji}</ThemedText>
      <ThemedText style={[styles.count, { color: textColor }]}>{count}</ThemedText>
    </Pressable>
  </Animated.View>;
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    flexWrap: 'wrap',
  },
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
  pickerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: Spacing.one,
  },
  pickerEmoji: {
    paddingHorizontal: Spacing.one,
    paddingVertical: Spacing.one,
    borderRadius: Radius.md,
  },
  pickerEmojiText: { fontSize: 26 },
  inlineContainer: { gap: 3, maxWidth: '100%' },
  inlinePicker: {
    flexDirection: 'row',
    alignItems: 'center',
    width: 274,
    maxWidth: '100%',
    borderWidth: 1,
    borderRadius: 24,
    padding: 4,
    marginTop: 2,
    shadowColor: '#102A1D',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 2,
  },
  inlineEmoji: {
    width: 44,
    height: 44,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inlineEmojiText: { fontSize: 23, lineHeight: 30 },
});
