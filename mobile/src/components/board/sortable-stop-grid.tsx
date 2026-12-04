import { Image } from 'expo-image';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { ThemedText } from '@/components/themed-text';
import { Ionicons } from '@/components/ui/brand-icons';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { TYPE_META } from '@/lib/board-display';
import type { BoardItem } from '@/lib/board-types';

const ROW_HEIGHT = 158;

export function SortableStopGrid({ items, onOpen, onReorder, onDrag }: {
  items: BoardItem[];
  onOpen: (item: BoardItem) => void;
  onReorder?: (ids: string[]) => void;
  onDrag: (active: boolean) => void;
}) {
  const [width, setWidth] = useState(0);
  const slot = (width + Spacing.three) / 2;

  const move = useCallback((from: number, to: number) => {
    if (!onReorder || from === to || to < 0 || to >= items.length) return;
    const ids = items.map((item) => item.id);
    const [id] = ids.splice(from, 1);
    ids.splice(to, 0, id);
    onReorder(ids);
  }, [items, onReorder]);

  return (
    <View style={styles.grid} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      {items.map((item, index) => (
        <StopTile key={item.id} item={item} index={index} count={items.length} slot={slot} onOpen={onOpen} onDrag={onDrag} onMove={onReorder && width > 0 ? move : undefined} />
      ))}
    </View>
  );
}

function StopTile({ item, index, count, slot, onOpen, onDrag, onMove }: {
  item: BoardItem;
  index: number;
  count: number;
  slot: number;
  onOpen: (item: BoardItem) => void;
  onDrag: (active: boolean) => void;
  onMove?: (from: number, to: number) => void;
}) {
  const theme = useTheme();
  const dragging = useSharedValue(false);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const pan = useMemo(() => Gesture.Pan()
    .enabled(Boolean(onMove) && count > 1)
    .activateAfterLongPress(240)
    .onStart(() => {
      dragging.set(true);
      scheduleOnRN(onDrag, true);
    })
    .onUpdate((event) => {
      x.set(event.translationX);
      y.set(event.translationY);
    })
    .onEnd((event) => {
      const column = Math.max(0, Math.min(1, (index % 2) + Math.round(event.translationX / slot)));
      const row = Math.max(0, Math.floor(index / 2) + Math.round(event.translationY / (ROW_HEIGHT + Spacing.three)));
      const target = Math.min(count - 1, row * 2 + column);
      if (onMove) scheduleOnRN(onMove, index, target);
    })
    .onFinalize(() => {
      if (dragging.get()) scheduleOnRN(onDrag, false);
      dragging.set(false);
      x.set(0);
      y.set(0);
    }), [count, dragging, index, onDrag, onMove, slot, x, y]);
  const motion = useAnimatedStyle(() => ({
    zIndex: dragging.get() ? 5 : 0,
    elevation: dragging.get() ? 8 : 0,
    transform: [{ translateX: x.get() }, { translateY: y.get() }, { scale: dragging.get() ? 1.04 : 1 }],
  }));
  return (
    <GestureDetector gesture={pan}>
      <Animated.View style={[styles.tile, slot > Spacing.three ? { width: slot - Spacing.three } : undefined, motion]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${TYPE_META[item.type].label}: ${item.title}`}
          accessibilityHint={onMove && count > 1 ? 'Hold and drag to reorder' : undefined}
          accessibilityActions={onMove ? [
            ...(index > 0 ? [{ name: 'earlier', label: 'Move earlier' }] : []),
            ...(index < count - 1 ? [{ name: 'later', label: 'Move later' }] : []),
          ] : undefined}
          onAccessibilityAction={({ nativeEvent }) => onMove?.(index, index + (nativeEvent.actionName === 'earlier' ? -1 : 1))}
          onPress={() => onOpen(item)}
          style={[styles.card, { borderColor: theme.borderSubtle, backgroundColor: theme.surfaceCard }]}
        >
          {item.imageUrl ? (
            <Image source={item.imageUrl} style={styles.preview} contentFit="cover" recyclingKey={item.id} />
          ) : (
            <View style={[styles.preview, styles.typeIcon, { backgroundColor: theme.backgroundElement }]}>
              <Ionicons name={TYPE_META[item.type].icon} size={25} color={theme.text} />
            </View>
          )}
          <View style={styles.copy}>
            <ThemedText type="smallBold" numberOfLines={2}>{item.title}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>{[TYPE_META[item.type].label, item.startTime?.slice(0, 5)].filter(Boolean).join(' · ')}</ThemedText>
          </View>
        </Pressable>
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.three },
  tile: { width: '47%', height: ROW_HEIGHT, borderRadius: Radius.lg },
  card: { flex: 1, borderWidth: StyleSheet.hairlineWidth, borderRadius: Radius.lg, overflow: 'hidden' },
  preview: { width: '100%', height: 80 },
  typeIcon: { alignItems: 'center', justifyContent: 'center' },
  copy: { paddingHorizontal: Spacing.two, paddingVertical: Spacing.one, gap: Spacing.half },
});
