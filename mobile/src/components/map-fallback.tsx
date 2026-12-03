import { Ionicons } from '@/components/ui/brand-icons';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export interface MapFallbackItem {
  id: string;
  title: string;
  subtitle?: string | null;
}

/** Useful map surface for Android builds that do not have a Maps SDK key. */
export function MapFallback({
  items,
  selectedId,
  onSelect,
}: {
  items: MapFallbackItem[];
  selectedId?: string | null;
  onSelect?: (id: string) => void;
}) {
  const theme = useTheme();
  const selected = items.find((item) => item.id === selectedId) ?? items[0];

  return (
    <View style={[styles.root, { backgroundColor: theme.backgroundElement }]}>
      <View pointerEvents="none" style={styles.roadMap}>
        <View style={[styles.road, styles.roadA, { backgroundColor: theme.surfaceCard }]} />
        <View style={[styles.road, styles.roadB, { backgroundColor: theme.surfaceCard }]} />
        <View style={[styles.road, styles.roadC, { backgroundColor: theme.surfaceCard }]} />
        <View style={[styles.park, { backgroundColor: `${theme.tertiary}26` }]} />
        <View style={[styles.water, { backgroundColor: `${theme.info}20` }]} />
      </View>

      <View style={[styles.notice, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
        <View style={[styles.noticeIcon, { backgroundColor: theme.primaryContainer }]}>
          <Ionicons name="map-outline" size={18} color={theme.primaryDark} />
        </View>
        <View style={styles.copy}>
          <ThemedText type="smallBold">Map preview</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            Add a Google Maps Android key to enable the interactive map. Your place search and itinerary are still available.
          </ThemedText>
        </View>
      </View>

      {selected ? (
        <Pressable
          onPress={() => onSelect?.(selected.id)}
          style={[styles.selected, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}
        >
          <Ionicons name="location" size={18} color={theme.primary} />
          <View style={styles.copy}>
            <ThemedText type="smallBold" numberOfLines={1}>{selected.title}</ThemedText>
            {selected.subtitle ? <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>{selected.subtitle}</ThemedText> : null}
          </View>
          {items.length > 1 ? <ThemedText type="smallBold" themeColor="textSecondary">+{items.length - 1}</ThemedText> : null}
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'center', padding: Spacing.four, overflow: 'hidden' },
  roadMap: { ...StyleSheet.absoluteFill, opacity: 0.9 },
  road: { position: 'absolute', height: 12, borderRadius: 8, opacity: 0.75 },
  roadA: { width: '130%', top: '28%', left: '-12%', transform: [{ rotate: '-18deg' }] },
  roadB: { width: '130%', top: '58%', left: '-12%', transform: [{ rotate: '13deg' }] },
  roadC: { width: '90%', top: '40%', left: '28%', transform: [{ rotate: '72deg' }] },
  park: { position: 'absolute', width: 140, height: 112, top: '8%', right: '4%', borderRadius: 32 },
  water: { position: 'absolute', width: 190, height: 84, bottom: '6%', left: '-4%', borderRadius: 42, transform: [{ rotate: '-18deg' }] },
  notice: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.two, padding: Spacing.three, borderWidth: 1, borderRadius: Radius.lg },
  noticeIcon: { width: 36, height: 36, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1, gap: 3 },
  selected: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, marginTop: Spacing.three, padding: Spacing.three, borderWidth: 1, borderRadius: Radius.lg },
});
