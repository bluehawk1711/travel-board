import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import MapView, { Marker } from 'react-native-maps';
import { SafeAreaView } from 'react-native-safe-area-context';

import { MapAttribution, MapTiles, mapType } from '@/components/map-tiles';
import { MapFallback } from '@/components/map-fallback';
import { ThemedText } from '@/components/themed-text';
import { Radius, Shadows, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useToastStore } from '@/lib/toast-store';
import { api, ApiError } from '@/lib/api';
import { track } from '@/lib/analytics';
import { sectionDate } from '@/lib/board-display';
import type { BoardItem } from '@/lib/board-types';
import type { PlaceResult } from '@/lib/types';
import { UI_MESSAGES } from '@travel-board/shared';
import { queryKeys } from '@/lib/query-keys';
import { canRenderNativeMap } from '@/lib/map-config';

interface MappedItem extends BoardItem {
  lat: number;
  lng: number;
}

interface LocatedItem {
  item: MappedItem;
  sectionIndex: number;
  sectionTitle: string;
}

/** Fallback region when a board has no located stop yet (Lisbon). */
const DEFAULT_REGION = {
  latitude: 38.7223,
  longitude: -9.1393,
  latitudeDelta: 0.2,
  longitudeDelta: 0.2,
};

/**
 * Map of every item on the board that has Places coordinates.
 *
 * Map ↔ day loop: a stop can open this screen focused (`?focus=<itemId>` from
 * the stop action sheet), a pin's card can jump back to its day (`?day=<index>`
 * on the board screen), and editors can search Google Places and drop a new
 * place straight into a day (EDITOR_V2_PLAN.md Phase 4.3).
 */
export default function BoardMapScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { id, focus, day } = useLocalSearchParams<{ id: string; focus?: string; day?: string }>();
  const mapRef = useRef<MapView>(null);
  const queryClient = useQueryClient();
  const showToast = useToastStore((s) => s.showToast);

  const query = useQuery({
    queryKey: queryKeys.board(id),
    queryFn: () => api.getBoard(id ?? ''),
    enabled: Boolean(id),
  });
  const board = query.data;
  const canEdit = board?.role === 'OWNER' || board?.role === 'EDITOR';

  const located: LocatedItem[] = useMemo(
    () =>
      query.data?.sections.flatMap((section, sectionIndex) =>
        day && section.id !== day ? [] : section.items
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
    [query.data, day],
  );

  const [selectedId, setSelectedId] = useState<string | null>(focus ?? null);
  const selected = located.find((row) => row.item.id === selectedId) ?? null;

  // ── Place search (add a place to a day straight from the map) ──────────────
  const [searchText, setSearchText] = useState('');
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<PlaceResult[]>([]);
  const [picked, setPicked] = useState<PlaceResult | null>(null);
  const [adding, setAdding] = useState(false);

  const runSearch = async () => {
    const q = searchText.trim();
    if (!q) return;
    setSearching(true);
    try {
      const found = await api.searchPlaces(q);
      setResults(found.slice(0, 6));
      track('clickSearchPlaces', { source: 'board-map', results: found.length });
    } catch (err) {
      showToast(
        err instanceof ApiError ? err.message : UI_MESSAGES.COMMON.GENERIC_ERROR,
        'error',
      );
    } finally {
      setSearching(false);
    }
  };

  const clearSearch = () => {
    setSearchText('');
    setResults([]);
    setPicked(null);
  };

  /** Drops the picked place into one of the board's days. */
  const addToDay = async (sectionId: string) => {
    if (!board || !picked) return;
    setAdding(true);
    try {
      await api.createItem(board.id, sectionId, {
        type: 'PLACE',
        title: picked.name,
        description: picked.catalogPlace?.shortDescription ?? picked.formattedAddress ?? undefined,
        imageUrl: picked.catalogPlace?.primaryImageUrl ?? undefined,
        placeCategory: picked.catalogPlace?.category.name,
        placeId: picked.placeId,
        lat: picked.location?.lat,
        lng: picked.location?.lng,
      });
      await queryClient.invalidateQueries({ queryKey: queryKeys.board(board.id) });
      track('clickAddPlaceOnMap', { boardId: board.id, sectionId });
      clearSearch();
      showToast(UI_MESSAGES.BOARDS.MAP_PLACE_ADDED, 'success');
    } catch (err) {
      showToast(
        err instanceof ApiError
          ? err.message
          : UI_MESSAGES.BOARDS.MAP_ADD_FAILED,
        'error',
      );
    } finally {
      setAdding(false);
    }
  };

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

  const first = located[0]?.item;
  const date = selected
    ? sectionDate(query.data?.startDate ?? null, selected.sectionIndex)
    : null;
  const days = board?.sections ?? [];

  return (
    <View style={styles.screen}>
      {canRenderNativeMap ? <MapView
        ref={mapRef}
        style={StyleSheet.absoluteFill}
        mapType={mapType}
        initialRegion={
          first
            ? {
                latitude: first.lat,
                longitude: first.lng,
                latitudeDelta: 0.2,
                longitudeDelta: 0.2,
              }
            : DEFAULT_REGION
        }
      >
        <MapTiles />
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
      </MapView> : (
        <MapFallback
          items={located.map(({ item }) => ({ id: item.id, title: item.title, subtitle: item.description }))}
          selectedId={selectedId}
          onSelect={setSelectedId}
        />
      )}
      {canRenderNativeMap ? <MapAttribution /> : null}

      <SafeAreaView style={styles.overlay} pointerEvents="box-none">
        <View style={styles.topRow}>
          <Pressable
            onPress={() => router.back()}
            style={[styles.backBtn, { backgroundColor: theme.background }]}
          >
            <ThemedText type="smallBold">{UI_MESSAGES.COMMON.BACK}</ThemedText>
          </Pressable>
          <View style={[styles.countBadge, { backgroundColor: theme.background }]}>
            <ThemedText type="small">
              {UI_MESSAGES.BOARDS.MAP_PLACE_COUNT(located.length)}
            </ThemedText>
          </View>
        </View>

        {/* Place search — editors can add a new place to a day from here. */}
        {canEdit ? (
          <View
            style={[
              styles.searchCard,
              {
                backgroundColor: theme.surfaceCard,
                borderColor: theme.borderSubtle,
              },
              Shadows.card,
            ]}
          >
            <View style={styles.searchRow}>
              <TextInput
                style={[
                  styles.searchInput,
                  {
                    backgroundColor: theme.backgroundElement,
                    color: theme.text,
                  },
                ]}
                placeholder={UI_MESSAGES.BOARDS.MAP_SEARCH_PLACEHOLDER}
                placeholderTextColor={theme.textSecondary}
                value={searchText}
                onChangeText={setSearchText}
                onSubmitEditing={() => void runSearch()}
                returnKeyType="search"
                clearButtonMode="while-editing"
              />
              <Pressable
                onPress={() => void runSearch()}
                disabled={searching || searchText.trim() === ''}
                style={({ pressed }) => [
                  styles.findBtn,
                  { backgroundColor: theme.primary },
                  pressed && { opacity: 0.85 },
                ]}
              >
                {searching ? (
                  <ActivityIndicator size="small" color={theme.onPrimary} />
                ) : (
                  <ThemedText type="smallBold" style={{ color: theme.onPrimary }}>
                    {UI_MESSAGES.BOARDS.MAP_SEARCH}
                  </ThemedText>
                )}
              </Pressable>
            </View>

            {results.length > 0 ? (
              <ScrollView style={styles.results} keyboardShouldPersistTaps="handled">
                {results.map((place) => (
                  <Pressable
                    key={place.placeId}
                    onPress={() => setPicked(place)}
                    style={({ pressed }) => [
                      styles.resultRow,
                      { borderColor: theme.borderSubtle },
                      pressed && { opacity: 0.7 },
                    ]}
                  >
                    <ThemedText type="smallBold" numberOfLines={1}>
                      {place.name}
                    </ThemedText>
                    {place.formattedAddress ? (
                      <ThemedText
                        type="small"
                        themeColor="textSecondary"
                        numberOfLines={1}
                      >
                        {place.formattedAddress}
                      </ThemedText>
                    ) : null}
                  </Pressable>
                ))}
              </ScrollView>
            ) : null}
          </View>
        ) : null}
      </SafeAreaView>

      {located.length === 0 && !canEdit ? (
        <View style={styles.emptyWrap} pointerEvents="box-none">
          <View
            style={[
              styles.emptyCard,
              { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle },
              Shadows.card,
            ]}
          >
            <ThemedText type="small" themeColor="textSecondary" style={styles.centerText}>
              {UI_MESSAGES.BOARDS.MAP_EMPTY}
            </ThemedText>
          </View>
        </View>
      ) : null}

      {/* Pin card of a stop that is already on the board. */}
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
                accessibilityLabel={UI_MESSAGES.COMMON.CLOSE}
              >
                <ThemedText type="small" themeColor="textSecondary">
                  {UI_MESSAGES.COMMON.CLOSE}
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
                {UI_MESSAGES.BOARDS.MAP_OPEN_DAY(selected.sectionTitle)}
              </ThemedText>
            </Pressable>
          </View>
        </SafeAreaView>
      ) : null}

      {/* Day picker for the place that was just searched. */}
      {picked ? (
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
                  {picked.name}
                </ThemedText>
                {picked.formattedAddress ? (
                  <ThemedText type="small" themeColor="textSecondary" numberOfLines={2}>
                    {picked.formattedAddress}
                  </ThemedText>
                ) : null}
              </View>
              <Pressable
                onPress={() => setPicked(null)}
                hitSlop={8}
                accessibilityLabel={UI_MESSAGES.COMMON.CLOSE}
              >
                <ThemedText type="small" themeColor="textSecondary">
                  {UI_MESSAGES.COMMON.CLOSE}
                </ThemedText>
              </Pressable>
            </View>

            {days.length === 0 ? (
              <ThemedText type="small" themeColor="textSecondary">
                {UI_MESSAGES.BOARDS.MAP_NO_DAYS}
              </ThemedText>
            ) : (
              <ScrollView style={styles.days} keyboardShouldPersistTaps="handled">
                {days.map((day, index) => (
                  <Pressable
                    key={day.id}
                    onPress={() => void addToDay(day.id)}
                    disabled={adding}
                    style={({ pressed }) => [
                      styles.dayRow,
                      { borderColor: theme.borderSubtle },
                      pressed && { opacity: 0.7 },
                    ]}
                  >
                    <ThemedText type="smallBold">
                      {UI_MESSAGES.BOARDS.MAP_ADD_TO_DAY(day.title, index + 1)}
                    </ThemedText>
                    {adding ? (
                      <ActivityIndicator size="small" color={theme.textSecondary} />
                    ) : (
                      <ThemedText type="small" themeColor="textSecondary">
                        {day.items.length}
                      </ThemedText>
                    )}
                  </Pressable>
                ))}
              </ScrollView>
            )}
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
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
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
  searchCard: {
    borderRadius: Radius.lg,
    borderWidth: 1,
    padding: Spacing.two,
    gap: Spacing.two,
  },
  searchRow: { flexDirection: 'row', gap: Spacing.two },
  searchInput: {
    flex: 1,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    fontSize: 15,
  },
  findBtn: {
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.three,
    justifyContent: 'center',
  },
  results: { maxHeight: 220 },
  resultRow: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingVertical: Spacing.two,
    gap: 2,
  },
  emptyWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.four,
  },
  emptyCard: {
    borderRadius: Radius.lg,
    borderWidth: 1,
    padding: Spacing.three,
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
  days: { maxHeight: 260 },
  dayRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingVertical: Spacing.two + Spacing.half,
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
