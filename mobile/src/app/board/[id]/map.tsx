import { LoadingSection } from '@/components/ui/loading-section';
import { ThemedInput } from '@/components/ui/themed-input';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PlaceMap } from '@/components/place-map';
import { DriveSummary } from '@/components/board/drive-summary';
import { Chip, PillButton } from '@/components/ui/pill-button';
import { ThemedText } from '@/components/themed-text';
import { Radius, Shadows, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useToastStore } from '@/lib/toast-store';
import { api, ApiError } from '@/lib/api';
import { track } from '@/lib/analytics';
import { sectionDate, sectionDateValue } from '@/lib/board-display';
import type { BoardItem } from '@/lib/board-types';
import type { PlaceResult } from '@/lib/types';
import { boardPlaceMetadata, driveRevision, UI_MESSAGES } from '@travel-board/shared';
import { queryKeys } from '@/lib/query-keys';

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
 * the stop action sheet), a pin's card can jump back to its day (`?day=<index>`
 * on the board screen), and editors can search Google Places and drop a new
 * place straight into a day (EDITOR_V2_PLAN.md Phase 4.3).
 */
export default function BoardMapScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { id, focus, day } = useLocalSearchParams<{ id: string; focus?: string; day?: string }>();
  const queryClient = useQueryClient();
  const showToast = useToastStore((s) => s.showToast);

  const query = useQuery({
    queryKey: queryKeys.board(id),
    queryFn: () => api.getBoard(id ?? ''),
    enabled: Boolean(id),
  });
  const board = query.data;
  const canEdit = board?.role === 'OWNER' || board?.role === 'EDITOR';
  const [chosenDayId, setChosenDayId] = useState<string>();
  const [drivingOpen, setDrivingOpen] = useState(false);
  const driveDay = board?.sections.find((section) => section.id === (chosenDayId ?? day)) ?? board?.sections[0];
  const activeDayId = chosenDayId ?? day ?? (drivingOpen ? driveDay?.id : undefined);
  const drive = useQuery({
    queryKey: ['board', id, 'drive', driveDay?.id, driveRevision(driveDay?.items ?? [])],
    queryFn: ({ signal }) => api.getBoardDrive(id, driveDay!.id, signal),
    enabled: false,
    retry: false,
    gcTime: 10 * 60_000,
  });

  const located: LocatedItem[] = useMemo(
    () =>
      query.data?.sections.flatMap((section, sectionIndex) =>
        activeDayId && section.id !== activeDayId ? [] : section.items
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
    [query.data, activeDayId],
  );

  const [selectedId, setSelectedId] = useState<string | null>(focus ?? null);
  const selected = located.find((row) => row.item.id === selectedId) ?? null;
  const pins = useMemo(() => located.map(({ item }) => ({
    placeId: item.id, name: item.title, lat: item.lat, lng: item.lng, rating: null, description: item.description,
  })), [located]);
  const first = pins[0];
  const region = useMemo(() => first ? {
    latitude: first.lat, longitude: first.lng, latitudeDelta: 0.2, longitudeDelta: 0.2,
  } : null, [first]);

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
        metadata: boardPlaceMetadata(picked.formattedAddress ?? '', ''),
        lat: picked.location?.lat,
        lng: picked.location?.lng,
        date: sectionDateValue(board.startDate, board.sections.findIndex((section) => section.id === sectionId)) ?? undefined,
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

  if (query.isLoading) {
    return (
      <SafeAreaView style={styles.center}>
        <LoadingSection for="map" />
      </SafeAreaView>
    );
  }

  const date = selected
    ? sectionDate(query.data?.startDate ?? null, selected.sectionIndex)
    : null;
  const days = (board?.sections ?? [])
    .map((section, index) => ({ section, index }))
    .filter(({ section }) => !activeDayId || section.id === activeDayId);

  return (
    <View style={styles.screen}>
      <PlaceMap places={pins} selectedId={selectedId} region={region} onSelect={setSelectedId} fitPlaces driveLine={drivingOpen && drive.data?.status === 'ready' ? drive.data.coordinates : undefined} />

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
          {driveDay ? <PillButton compact variant="secondary" label={drivingOpen ? 'Hide drive' : 'Drive'} onPress={() => { setSelectedId(null); setDrivingOpen((open) => !open); }} /> : null}
        </View>
        {drivingOpen && driveDay ? (
          <>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.driveDays}>
              {board?.sections.map((section) => <Chip key={section.id} label={section.title} active={section.id === driveDay.id} onPress={() => { setSelectedId(null); setChosenDayId(section.id); }} />)}
            </ScrollView>
            <DriveSummary boardId={id} day={driveDay} drive={drive.data} busy={drive.isFetching} error={drive.error?.message ?? null} onCalculate={() => void drive.refetch()} onSelect={setSelectedId} onOpenPlace={(place) => {
              const visitDate = sectionDateValue(board?.startDate ?? null, board?.sections.findIndex((section) => section.id === driveDay.id) ?? -1);
              router.push({ pathname: '/catalog', params: { place, ...(visitDate ? { date: visitDate } : {}) } });
            }} />
          </>
        ) : null}

        {/* Place search — editors can add a new place to a day from here. */}
        {canEdit && !drivingOpen ? (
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
              <ThemedInput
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
      {picked && !drivingOpen ? (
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
                {days.map(({ section: day, index }) => (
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
  driveDays: { gap: Spacing.two, alignItems: 'center' },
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
