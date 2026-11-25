import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import MapView, { Marker } from 'react-native-maps';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Radius, Shadows, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api } from '@/lib/api';
import { sectionDate } from '@/lib/board-display';
import type { BoardItem } from '@/lib/board-types';

interface MappedItem extends BoardItem {
  lat: number;
  lng: number;
}

interface LocatedItem {
  item: MappedItem;
  sectionIndex: number;
  sectionTitle: string;
}

/**
 * Map of every item on the board that has Places coordinates.
 *
 * Map ↔ day loop: a stop can open this screen focused (`?focus=<itemId>` from
 * the stop action sheet), and a pin's card can jump back to its day
 * (`?day=<index>` on the board screen).
 */
export default function BoardMapScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { id, focus } = useLocalSearchParams<{ id: string; focus?: string }>();
  const mapRef = useRef<MapView>(null);

  const query = useQuery({
    queryKey: ['board', id],
    queryFn: () => api.getBoard(id ?? ''),
    enabled: Boolean(id),
  });

  const located: LocatedItem[] = useMemo(
    () =>
      query.data?.sections.flatMap((section, sectionIndex) =>
        section.items
          .filter((item) => item.lat != null && item.lng != null)
          .map((item) => ({
            item: {
              ...item,
              lat: item.lat as number,
              lng: item.lng as number,
            },
            sectionIndex,
            sectionTitle: section.title,
          })),
      ) ?? [],
    [query.data],
  );

  const [selectedId, setSelectedId] = useState<string | null>(focus ?? null);
  const selected = located.find((row) => row.item.id === selectedId) ?? null;

  // Center on the stop the caller asked for (it arrives after the board loads).
  // `selectedId` already starts as `focus`, so this effect only moves the map.
  useEffect(() => {
    if (!focus) return;
    const target = located.find((row) => row.item.id === focus);
    if (!target) return;
    mapRef.current?.animateToRegion(
      {
        latitude: target.item.lat,
        longitude: target.item.lng,
        latitudeDelta: 0.06,
        longitudeDelta: 0.06,
      },
      350,
    );
  }, [focus, located]);

  if (query.isLoading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator color={theme.textSecondary} />
      </SafeAreaView>
    );
  }

  if (located.length === 0) {
    return (
      <SafeAreaView style={styles.center}>
        <ThemedText themeColor="textSecondary" style={styles.centerText}>
          No located places on this board yet. Add items by searching Google
          Places and they will show up here.
        </ThemedText>
        <Pressable onPress={() => router.back()}>
          <ThemedText type="small" themeColor="textSecondary">
            Go back
          </ThemedText>
        </Pressable>
      </SafeAreaView>
    );
  }

  const first = located[0].item;
  const date = selected
    ? sectionDate(query.data?.startDate ?? null, selected.sectionIndex)
    : null;

  return (
    <View style={styles.screen}>
      <MapView
        ref={mapRef}
        style={StyleSheet.absoluteFill}
        initialRegion={{
          latitude: first.lat,
          longitude: first.lng,
          latitudeDelta: 0.2,
          longitudeDelta: 0.2,
        }}
      >
        {located.map(({ item }) => (
          <Marker
            key={item.id}
            coordinate={{ latitude: item.lat, longitude: item.lng }}
            title={item.title}
            description={item.description ?? undefined}
            pinColor={item.id === selectedId ? theme.primary : undefined}
            onPress={() => setSelectedId(item.id)}
          />
        ))}
      </MapView>

      <SafeAreaView style={styles.overlay} pointerEvents="box-none">
        <Pressable
          onPress={() => router.back()}
          style={[styles.backBtn, { backgroundColor: theme.background }]}
        >
          <ThemedText type="smallBold">← Back</ThemedText>
        </Pressable>
        <View style={[styles.countBadge, { backgroundColor: theme.background }]}>
          <ThemedText type="small">
            {located.length} {located.length === 1 ? 'place' : 'places'}
          </ThemedText>
        </View>
      </SafeAreaView>

      {selected ? (
        <SafeAreaView style={styles.sheetWrap} edges={['bottom']} pointerEvents="box-none">
          <View
            style={[
              styles.sheet,
              {
                backgroundColor: theme.surfaceCard,
                borderColor: theme.borderSubtle,
              },
              Shadows.nav,
            ]}
          >
            <View style={styles.sheetHead}>
              <View style={styles.sheetText}>
                <ThemedText type="smallBold" numberOfLines={2} style={styles.sheetTitle}>
                  {selected.item.title}
                </ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {selected.sectionTitle}
                  {date ? ` · ${date}` : ''}
                </ThemedText>
              </View>
              <Pressable
                onPress={() => setSelectedId(null)}
                hitSlop={8}
                accessibilityLabel="Close place card"
              >
                <ThemedText type="small" themeColor="textSecondary">
                  Close
                </ThemedText>
              </Pressable>
            </View>
            <Pressable
              onPress={() =>
                router.push({
                  pathname: '/board/[id]',
                  params: {
                    id: id ?? '',
                    day: String(selected.sectionIndex),
                  },
                })
              }
              style={[styles.openDayBtn, { backgroundColor: theme.primary }]}
            >
              <ThemedText type="smallBold" style={{ color: theme.onPrimary }}>
                Open {selected.sectionTitle}
              </ThemedText>
            </Pressable>
          </View>
        </SafeAreaView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.three,
  },
  backBtn: {
    borderRadius: Spacing.three,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  countBadge: {
    borderRadius: Spacing.three,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  sheetWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    padding: Spacing.three,
  },
  sheet: {
    borderRadius: Radius.xl,
    borderWidth: 1,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  sheetHead: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.two,
  },
  sheetText: { flex: 1, gap: 2 },
  sheetTitle: { fontSize: 15, lineHeight: 20 },
  openDayBtn: {
    borderRadius: Radius.full,
    paddingVertical: Spacing.two,
    alignItems: 'center',
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.four,
    gap: Spacing.three,
  },
  centerText: { textAlign: 'center' },
});