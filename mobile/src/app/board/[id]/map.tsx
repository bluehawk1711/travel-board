import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import * as Location from 'expo-location';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  boardPlaceMetadata,
  canEditBoard,
  comparePosition,
  driveRevision,
  isDestination,
  UI_MESSAGES,
} from '@travel-board/shared';

import { DriveSummary } from '@/components/board/drive-summary';
import { PlaceMap } from '@/components/place-map';
import { ThemedText } from '@/components/themed-text';
import { AppSelect } from '@/components/ui/app-select';
import { AppSheet } from '@/components/ui/app-sheet';
import { Ionicons } from '@/components/ui/brand-icons';
import { EmptySection } from '@/components/ui/empty-section';
import { IconButton } from '@/components/ui/icon-button';
import { LoadingSection } from '@/components/ui/loading-section';
import { PillButton } from '@/components/ui/pill-button';
import { ThemedInput } from '@/components/ui/themed-input';
import { MaxContentWidth, Radius, Shadows, Spacing } from '@/constants/theme';
import { useResolvedScheme, useTheme } from '@/hooks/use-theme';
import { api, ApiError } from '@/lib/api';
import { track } from '@/lib/analytics';
import {
  formatStraightLineDistance,
  sectionDate,
  sectionDateValue,
  straightLineDistanceMeters,
} from '@/lib/board-display';
import type { BoardItem } from '@/lib/board-types';
import type { MapRegion } from '@/lib/map-config';
import { queryKeys } from '@/lib/query-keys';
import { useToastStore } from '@/lib/toast-store';
import type { PlaceResult } from '@/lib/types';

interface OrderedStop {
  item: BoardItem;
  sectionIndex: number;
  sectionTitle: string;
  /** Position among every place shown in the list. */
  sequence: number;
  /** Position among places that have map coordinates. */
  mapSequence: number | null;
  lat: number | null;
  lng: number | null;
  distanceFromPreviousMeters: number | null;
}

interface LocatedStop extends OrderedStop {
  lat: number;
  lng: number;
  mapSequence: number;
}

type MapViewMode = 'list' | 'map';

/**
 * Scoutboard map and ordered place list.
 *
 * Map ↔ day loop: a stop can open this screen focused (`?focus=<itemId>` from
 * the stop action sheet), a pin's sheet can open its day or place, and editors
 * can search and add a new place straight into a day from the header button.
 */
export default function BoardMapScreen() {
  const theme = useTheme();
  const dark = useResolvedScheme() === 'dark';
  const router = useRouter();
  const { width, height } = useWindowDimensions();
  const { id, focus, day } = useLocalSearchParams<{ id: string; focus?: string; day?: string }>();
  const queryClient = useQueryClient();
  const showToast = useToastStore((s) => s.showToast);

  const brand = dark ? theme.accent : '#F26A1D';
  const onBrand = dark ? '#141414' : '#FFFFFF';
  const pageBackground = dark ? theme.background : '#F5F3EF';
  const sheetColor = dark ? theme.surfaceCard : '#FFFFFF';
  const sheetHeight = Math.min(Math.max(Math.round(height * 0.4), 240), 360);
  const pageWidth = Math.min(width, MaxContentWidth);

  const [view, setView] = useState<MapViewMode>('map');
  const [userRegion, setUserRegion] = useState<MapRegion | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);

  const query = useQuery({
    queryKey: queryKeys.board(id),
    queryFn: () => api.getBoard(id ?? ''),
    enabled: Boolean(id),
  });
  const board = query.data;
  const canEdit = canEditBoard(board);

  const [chosenDayId, setChosenDayId] = useState<string>();
  const [drivingOpen, setDrivingOpen] = useState(false);
  const driveDay =
    board?.sections.find((section) => section.id === (chosenDayId ?? day)) ??
    board?.sections[0];
  const activeDayId = chosenDayId ?? day ?? (drivingOpen ? driveDay?.id : undefined);
  const drive = useQuery({
    queryKey: ['board', id, 'drive', driveDay?.id, driveRevision(driveDay?.items ?? [])],
    queryFn: ({ signal }) => api.getBoardDrive(id, driveDay!.id, signal),
    enabled: false,
    retry: false,
    gcTime: 10 * 60_000,
  });

  const ordered = useMemo<OrderedStop[]>(() => {
    let sequence = 0;
    let mapSequence = 0;
    let previous: OrderedStop | null = null;
    return (
      query.data?.sections.flatMap((section, sectionIndex) => {
        if (activeDayId && section.id !== activeDayId) return [];
        return section.items
          .filter(isDestination)
          .sort(comparePosition)
          .map((item) => {
            sequence += 1;
            const lat =
              item.lat != null && Number.isFinite(item.lat) ? item.lat : null;
            const lng =
              item.lng != null && Number.isFinite(item.lng) ? item.lng : null;
            const hasCoordinates = lat != null && lng != null;
            if (hasCoordinates) mapSequence += 1;
            const distance =
              hasCoordinates &&
              previous &&
              previous.lat != null &&
              previous.lng != null
                ? straightLineDistanceMeters(
                    { latitude: previous.lat, longitude: previous.lng },
                    { latitude: lat, longitude: lng },
                  )
                : null;
            const stop: OrderedStop = {
              item,
              sectionIndex,
              sectionTitle: section.title,
              sequence,
              mapSequence: hasCoordinates ? mapSequence : null,
              lat,
              lng,
              distanceFromPreviousMeters: distance,
            };
            previous = stop;
            return stop;
          });
      }) ?? []
    );
  }, [activeDayId, query.data]);

  const located = useMemo<LocatedStop[]>(
    () =>
      ordered.flatMap((stop) =>
        stop.lat == null || stop.lng == null || stop.mapSequence == null
          ? []
          : [
              {
                ...stop,
                lat: stop.lat,
                lng: stop.lng,
                mapSequence: stop.mapSequence,
              },
            ],
      ),
    [ordered],
  );

  const totalDistanceMeters = useMemo(
    () =>
      ordered.reduce(
        (sum, stop) => sum + (stop.distanceFromPreviousMeters ?? 0),
        0,
      ),
    [ordered],
  );

  const [selectedId, setSelectedId] = useState<string | null>(focus ?? null);
  const selected = located.find((row) => row.item.id === selectedId) ?? null;
  const selectedStop = selectedId
    ? ordered.find((stop) => stop.item.id === selectedId) ?? null
    : null;
  const pins = useMemo(
    () =>
      located.map((row) => ({
        placeId: row.item.id,
        name: row.item.title,
        lat: row.lat,
        lng: row.lng,
        rating: null,
        description: row.item.description,
        sequence: row.mapSequence,
      })),
    [located],
  );
  const first = pins[0];
  const region = useMemo(
    () =>
      first
        ? {
            latitude: first.lat,
            longitude: first.lng,
            latitudeDelta: 0.2,
            longitudeDelta: 0.2,
          }
        : null,
    [first],
  );

  const locate = useMutation({
    mutationFn: async (): Promise<MapRegion> => {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) {
        throw new Error(UI_MESSAGES.BOARDS.LOCATION_PERMISSION_NEEDED);
      }
      const { coords } = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      return {
        latitude: coords.latitude,
        longitude: coords.longitude,
        latitudeDelta: 0.05,
        longitudeDelta: 0.05,
      };
    },
    onSuccess: (point) => {
      setSelectedId(null);
      setUserRegion(point);
      setView('map');
    },
    onError: (error) => {
      showToast(
        error instanceof Error ? error.message : UI_MESSAGES.COMMON.GENERIC_ERROR,
        'error',
      );
    },
  });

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

  const closeSearch = () => {
    setSearchOpen(false);
    clearSearch();
  };

  /** Drops the picked place into one of the board's days. */
  const addToDay = async (sectionId: string) => {
    if (!board || !picked) return;
    setAdding(true);
    try {
      await api.createItem(board.id, sectionId, {
        type: 'PLACE',
        title: picked.name,
        description:
          picked.catalogPlace?.shortDescription ??
          picked.formattedAddress ??
          undefined,
        imageUrl: picked.catalogPlace?.primaryImageUrl ?? undefined,
        placeCategory: picked.catalogPlace?.category.name,
        placeId: picked.placeId,
        metadata: boardPlaceMetadata(picked.formattedAddress ?? '', ''),
        lat: picked.location?.lat,
        lng: picked.location?.lng,
        date:
          sectionDateValue(
            board.startDate,
            board.sections.findIndex((section) => section.id === sectionId),
          ) ?? undefined,
      });
      await queryClient.invalidateQueries({ queryKey: queryKeys.board(board.id) });
      track('clickAddPlaceOnMap', { boardId: board.id, sectionId });
      clearSearch();
      setSearchOpen(false);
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

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)');
  };

  const openStop = (stop: OrderedStop) => {
    if (stop.item.placeId) {
      const visitDate = sectionDateValue(board?.startDate ?? null, stop.sectionIndex);
      router.push({
        pathname: '/catalog',
        params: {
          place: stop.item.placeId,
          ...(visitDate ? { date: visitDate } : {}),
        },
      });
      return;
    }
    router.push({
      pathname: '/board/[id]',
      params: { id: id ?? '', day: String(stop.sectionIndex) },
    });
  };

  const backIcon = Platform.OS === 'android' ? 'arrow-back' : 'chevron-back';

  if (query.isLoading) {
    return (
      <SafeAreaView
        edges={['top', 'left', 'right', 'bottom']}
        style={[styles.screen, { backgroundColor: pageBackground }]}
      >
        <View style={[styles.header, { width: pageWidth }]}>
          <IconButton
            icon={backIcon}
            label="Go back"
            onPress={goBack}
            size={40}
            color={theme.text}
          />
          <ThemedText style={styles.headerTitle} numberOfLines={1}>
            Scoutboard map
          </ThemedText>
          <View style={styles.headerSpacer} />
        </View>
        <View style={styles.center}>
          <LoadingSection for="map" />
        </View>
      </SafeAreaView>
    );
  }

  if (query.isError || !board) {
    return (
      <SafeAreaView
        edges={['top', 'left', 'right', 'bottom']}
        style={[styles.screen, { backgroundColor: pageBackground }]}
      >
        <View style={[styles.header, { width: pageWidth }]}>
          <IconButton
            icon={backIcon}
            label="Go back"
            onPress={goBack}
            size={40}
            color={theme.text}
          />
          <ThemedText style={styles.headerTitle} numberOfLines={1}>
            Scoutboard map
          </ThemedText>
          <View style={styles.headerSpacer} />
        </View>
        <View style={styles.center}>
          <EmptySection
            icon="map-outline"
            title="Scoutboard unavailable"
            description={
              query.error instanceof Error
                ? query.error.message
                : 'This scoutboard could not be loaded.'
            }
            action="Try again"
            onAction={() => void query.refetch()}
          />
        </View>
      </SafeAreaView>
    );
  }

  const date = selectedStop
    ? sectionDate(board.startDate ?? null, selectedStop.sectionIndex)
    : null;
  const selectedLegLabel = formatStraightLineDistance(
    selectedStop?.distanceFromPreviousMeters,
  );
  const days = board.sections
    .map((section, index) => ({ section, index }))
    .filter(({ section }) => !activeDayId || section.id === activeDayId);

  const title = (count: number) =>
    `${count} ${count === 1 ? 'Place' : 'Places'} in this Scoutboard`;
  const distanceSummary =
    totalDistanceMeters > 0
      ? `${formatStraightLineDistance(totalDistanceMeters)} straight-line between ordered stops`
      : null;

  return (
    <SafeAreaView
      edges={['top', 'left', 'right', 'bottom']}
      style={[styles.screen, { backgroundColor: pageBackground }]}
    >
      <View style={[styles.header, { width: pageWidth }]}>
        <IconButton
          icon={backIcon}
          label="Go back"
          onPress={goBack}
          size={40}
          color={theme.text}
        />
        <ThemedText style={styles.headerTitle} numberOfLines={1}>
          {board.title}
        </ThemedText>
        <View style={styles.headerActions}>
          {canEdit ? (
            <IconButton
              icon="search-outline"
              label="Add a place"
              onPress={() => {
                setSelectedId(null);
                setSearchOpen(true);
              }}
              size={40}
              color={theme.text}
            />
          ) : null}
          <IconButton
            icon={view === 'map' ? 'map-outline' : 'list-outline'}
            label={view === 'map' ? 'Show list' : 'Show map'}
            onPress={() => setView(view === 'map' ? 'list' : 'map')}
            size={40}
            color={theme.text}
          />
        </View>
      </View>

      <View style={[styles.controlsRow, { width: pageWidth }]}>
        <View
          style={[
            styles.segment,
            { backgroundColor: theme.backgroundElement, borderColor: theme.borderSubtle },
          ]}
        >
          {(['list', 'map'] as const).map((option) => {
            const active = view === option;
            return (
              <Pressable
                key={option}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                accessibilityLabel={option === 'list' ? 'List view' : 'Map view'}
                onPress={() => setView(option)}
                style={[styles.segmentItem, active && { backgroundColor: brand }]}
              >
                <ThemedText
                  type="smallBold"
                  style={{ color: active ? onBrand : theme.textSecondary }}
                >
                  {option === 'list' ? 'List' : 'Map'}
                </ThemedText>
              </Pressable>
            );
          })}
        </View>
        {driveDay ? (
          <PillButton
            compact
            variant={drivingOpen ? 'primary' : 'secondary'}
            label="Drive"
            leadingIcon={
              <Ionicons
                name="car-outline"
                size={15}
                color={drivingOpen ? theme.onPrimary : theme.text}
              />
            }
            onPress={() => {
              setSelectedId(null);
              setDrivingOpen((open) => !open);
            }}
            style={styles.driveButton}
          />
        ) : null}
      </View>

      {drivingOpen && driveDay ? (
        <View
          style={[
            styles.drivePanel,
            { width: pageWidth, backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle },
            Shadows.card,
          ]}
        >
          <AppSelect
            label="Route day"
            value={driveDay.id}
            options={board.sections.map((section) => ({
              value: section.id,
              label: section.title,
            }))}
            onChange={(sectionId) => {
              setSelectedId(null);
              setChosenDayId(sectionId);
            }}
          />
          <DriveSummary
            boardId={id}
            day={driveDay}
            drive={drive.data}
            busy={drive.isFetching}
            error={drive.error?.message ?? null}
            onCalculate={() => void drive.refetch()}
            onSelect={setSelectedId}
            onOpenPlace={(place) => {
              const visitDate = sectionDateValue(
                board.startDate ?? null,
                board.sections.findIndex((section) => section.id === driveDay.id) ?? -1,
              );
              router.push({
                pathname: '/catalog',
                params: { place, ...(visitDate ? { date: visitDate } : {}) },
              });
            }}
          />
        </View>
      ) : null}

      {view === 'map' ? (
        <View style={styles.mapWrap}>
          <PlaceMap
            places={pins}
            selectedId={selectedId}
            region={userRegion ?? region}
            fitPlaces={!userRegion}
            fitBottomInset={sheetHeight + 24}
            appearance="teardrop"
            onSelect={(placeId) => setSelectedId(placeId)}
            driveLine={
              drivingOpen && drive.data?.status === 'ready'
                ? drive.data.coordinates
                : undefined
            }
          />

          {located.length === 0 ? (
            <View
              pointerEvents="none"
              style={[styles.mapEmptyWrap, { bottom: sheetHeight + Spacing.four }]}
            >
              <View
                style={[
                  styles.mapEmptyCard,
                  { backgroundColor: sheetColor, borderColor: theme.borderSubtle },
                  Shadows.card,
                ]}
              >
                <ThemedText type="small" themeColor="textSecondary" style={styles.centerText}>
                  {UI_MESSAGES.BOARDS.MAP_EMPTY}
                </ThemedText>
              </View>
            </View>
          ) : null}

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Show my location"
            onPress={() => locate.mutate()}
            disabled={locate.isPending}
            style={({ pressed }) => [
              styles.locateButton,
              {
                bottom: sheetHeight + 12,
                backgroundColor: theme.surfaceCard,
                borderColor: theme.borderSubtle,
              },
              Shadows.card,
              pressed && styles.pressed,
            ]}
          >
            {locate.isPending ? (
              <ActivityIndicator size="small" color={theme.text} />
            ) : (
              <Ionicons name="locate" size={21} color={theme.text} />
            )}
          </Pressable>

          <View
            style={[
              styles.mapPanel,
              {
                height: sheetHeight,
                backgroundColor: sheetColor,
                borderColor: theme.borderSubtle,
              },
              Shadows.card,
            ]}
          >
            <View style={[styles.handle, { backgroundColor: theme.borderSubtle }]} />
            <View style={styles.panelHeader}>
              <ThemedText style={styles.panelTitle} numberOfLines={1}>
                {title(ordered.length)}
              </ThemedText>
              {distanceSummary ? (
                <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                  {distanceSummary}
                </ThemedText>
              ) : null}
            </View>
            <ScrollView
              contentContainerStyle={styles.stopList}
              showsVerticalScrollIndicator={false}
            >
              {ordered.length > 0 ? (
                ordered.map((stop) => (
                  <StopRow
                    key={stop.item.id}
                    stop={stop}
                    onPress={() => openStop(stop)}
                  />
                ))
              ) : (
                <ThemedText type="small" themeColor="textSecondary" style={styles.emptyListText}>
                  No places in this scoutboard yet.
                </ThemedText>
              )}
            </ScrollView>
          </View>
        </View>
      ) : (
        <View
          style={[
            styles.listPanel,
            { backgroundColor: sheetColor, borderColor: theme.borderSubtle },
          ]}
        >
          <View style={styles.panelHeader}>
            <ThemedText style={styles.panelTitle} numberOfLines={1}>
              {title(ordered.length)}
            </ThemedText>
            {distanceSummary ? (
              <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                {distanceSummary}
              </ThemedText>
            ) : null}
          </View>
          <ScrollView
            contentContainerStyle={styles.stopList}
            showsVerticalScrollIndicator={false}
          >
            {ordered.length > 0 ? (
              ordered.map((stop) => (
                <StopRow
                  key={stop.item.id}
                  stop={stop}
                  onPress={() => openStop(stop)}
                />
              ))
            ) : (
              <EmptySection
                icon="location-outline"
                title="No places in this scoutboard yet."
                description={canEdit ? 'Use the search button to add a place.' : undefined}
              />
            )}
          </ScrollView>
        </View>
      )}

      {selected && selectedStop ? (
        <AppSheet title={selected.item.title} onClose={() => setSelectedId(null)}>
          <ThemedText type="small" themeColor="textSecondary">
            {selected.sectionTitle}
            {date ? ` · ${date}` : ''}
          </ThemedText>
          {selectedLegLabel ? (
            <View style={styles.sheetDistanceRow}>
              <Ionicons
                name="navigate-outline"
                size={15}
                color={theme.textSecondary}
              />
              <ThemedText type="small" themeColor="textSecondary">
                {selectedLegLabel} from previous stop
              </ThemedText>
            </View>
          ) : null}
          {selected.item.description ? (
            <ThemedText type="small">{selected.item.description}</ThemedText>
          ) : null}
          <PillButton
            label={UI_MESSAGES.BOARDS.MAP_OPEN_DAY(selected.sectionTitle)}
            onPress={() => {
              setSelectedId(null);
              router.push({
                pathname: '/board/[id]',
                params: { id: id ?? '', day: String(selected.sectionIndex) },
              });
            }}
          />
          {selected.item.placeId ? (
            <PillButton
              variant="secondary"
              label="Open place details"
              onPress={() => {
                const place = selected.item.placeId;
                if (!place) return;
                const visitDate = sectionDateValue(
                  board.startDate ?? null,
                  selected.sectionIndex,
                );
                setSelectedId(null);
                router.push({
                  pathname: '/catalog',
                  params: { place, ...(visitDate ? { date: visitDate } : {}) },
                });
              }}
            />
          ) : null}
        </AppSheet>
      ) : null}

      {/* Search for editors: add a place to a day without leaving the map. */}
      <AppSheet
        visible={searchOpen}
        title={picked ? picked.name : 'Add a place'}
        onClose={closeSearch}
        expanded
      >
        {picked ? (
          <>
            {picked.formattedAddress ? (
              <ThemedText type="small" themeColor="textSecondary">
                {picked.formattedAddress}
              </ThemedText>
            ) : null}
            <PillButton
              compact
              variant="ghost"
              label="Back to search"
              onPress={() => setPicked(null)}
            />
            {days.length === 0 ? (
              <ThemedText type="small" themeColor="textSecondary">
                {UI_MESSAGES.BOARDS.MAP_NO_DAYS}
              </ThemedText>
            ) : (
              <View>
                {days.map(({ section: targetDay, index }) => (
                  <Pressable
                    key={targetDay.id}
                    accessibilityRole="button"
                    accessibilityLabel={UI_MESSAGES.BOARDS.MAP_ADD_TO_DAY(targetDay.title, index + 1)}
                    onPress={() => void addToDay(targetDay.id)}
                    disabled={adding}
                    style={({ pressed }) => [
                      styles.dayRow,
                      { borderColor: theme.borderSubtle },
                      pressed && { opacity: 0.7 },
                    ]}
                  >
                    <ThemedText type="smallBold">
                      {UI_MESSAGES.BOARDS.MAP_ADD_TO_DAY(targetDay.title, index + 1)}
                    </ThemedText>
                    {adding ? (
                      <ActivityIndicator size="small" color={theme.textSecondary} />
                    ) : (
                      <ThemedText type="small" themeColor="textSecondary">
                        {targetDay.items.length}
                      </ThemedText>
                    )}
                  </Pressable>
                ))}
              </View>
            )}
          </>
        ) : (
          <>
            <View style={styles.searchRow}>
              <ThemedInput
                style={[
                  styles.searchInput,
                  { backgroundColor: theme.backgroundElement, color: theme.text },
                ]}
                placeholder={UI_MESSAGES.BOARDS.MAP_SEARCH_PLACEHOLDER}
                placeholderTextColor={theme.textSecondary}
                value={searchText}
                onChangeText={setSearchText}
                onSubmitEditing={() => void runSearch()}
                returnKeyType="search"
                clearButtonMode="while-editing"
                autoFocus
              />
              <Pressable
                onPress={() => void runSearch()}
                disabled={searching || searchText.trim() === ''}
                style={({ pressed }) => [
                  styles.findBtn,
                  { backgroundColor: brand, opacity: searchText.trim() === '' ? 0.55 : 1 },
                  pressed && { opacity: 0.85 },
                ]}
              >
                {searching ? (
                  <ActivityIndicator size="small" color={onBrand} />
                ) : (
                  <ThemedText type="smallBold" style={{ color: onBrand }}>
                    {UI_MESSAGES.BOARDS.MAP_SEARCH}
                  </ThemedText>
                )}
              </Pressable>
            </View>

            {results.length > 0 ? (
              <View>
                {results.map((place) => (
                  <Pressable
                    key={place.placeId}
                    accessibilityRole="button"
                    accessibilityLabel={`Add ${place.name}`}
                    onPress={() => {
                      Keyboard.dismiss();
                      setPicked(place);
                    }}
                    style={({ pressed }) => [
                      styles.resultRow,
                      { borderColor: theme.borderSubtle },
                      pressed && { opacity: 0.7 },
                    ]}
                  >
                    <Ionicons
                      name="location-outline"
                      size={18}
                      color={theme.textSecondary}
                    />
                    <View style={styles.resultCopy}>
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
                    </View>
                    <Ionicons
                      name="add-circle-outline"
                      size={20}
                      color={brand}
                    />
                  </Pressable>
                ))}
              </View>
            ) : (
              <ThemedText type="small" themeColor="textSecondary">
                Search a place by name, then pick a day to add it.
              </ThemedText>
            )}
          </>
        )}
      </AppSheet>
    </SafeAreaView>
  );
}

function StopRow({ stop, onPress }: { stop: OrderedStop; onPress: () => void }) {
  const theme = useTheme();
  const dark = useResolvedScheme() === 'dark';
  const brand = dark ? theme.accent : '#F26A1D';
  const onBrand = dark ? '#141414' : '#FFFFFF';
  const distanceLabel = formatStraightLineDistance(stop.distanceFromPreviousMeters);
  const category = stop.item.placeCategory?.trim() || 'Place';
  const meta = [category, distanceLabel ? `${distanceLabel} from previous` : null]
    .filter(Boolean)
    .join(' · ');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${stop.sequence}. ${stop.item.title}${distanceLabel ? `, ${distanceLabel} from previous stop` : ''}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.stopRow,
        { borderColor: theme.borderSubtle },
        pressed && styles.pressed,
      ]}
    >
      <View style={[styles.stopThumb, { backgroundColor: theme.backgroundElement }]}>
        {stop.item.imageUrl ? (
          <Image
            source={{ uri: stop.item.imageUrl }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            transition={140}
            recyclingKey={stop.item.id}
          />
        ) : (
          <Ionicons name="location-outline" size={22} color={theme.textSecondary} />
        )}
        <View style={[styles.stopNumber, { backgroundColor: brand }]}>
          <ThemedText style={[styles.stopNumberText, { color: onBrand }]}>
            {stop.sequence}
          </ThemedText>
        </View>
      </View>
      <View style={styles.stopCopy}>
        <ThemedText type="smallBold" numberOfLines={1} style={styles.stopTitle}>
          {stop.item.title}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
          {meta}
        </ThemedText>
      </View>
      <Ionicons name="chevron-forward" size={18} color={theme.textSecondary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    gap: Spacing.one,
    paddingHorizontal: Spacing.two,
    paddingTop: Spacing.one,
    paddingBottom: Spacing.one,
    minHeight: 50,
  },
  headerTitle: {
    flex: 1,
    textAlign: 'center',
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  headerActions: { flexDirection: 'row', alignItems: 'center' },
  headerSpacer: { width: 40 },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.four,
    paddingBottom: Spacing.two,
  },
  segment: {
    flex: 1,
    maxWidth: 260,
    flexDirection: 'row',
    alignItems: 'center',
    padding: 4,
    borderRadius: Radius.full,
    borderWidth: StyleSheet.hairlineWidth,
  },
  segmentItem: {
    flex: 1,
    minHeight: 36,
    borderRadius: Radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  driveButton: { minHeight: 40 },
  drivePanel: {
    alignSelf: 'center',
    marginHorizontal: Spacing.four,
    marginBottom: Spacing.two,
    padding: Spacing.two,
    gap: Spacing.two,
    borderRadius: Radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  mapWrap: { flex: 1, overflow: 'hidden' },
  mapEmptyWrap: {
    position: 'absolute',
    left: Spacing.four,
    right: Spacing.four,
    alignItems: 'center',
  },
  mapEmptyCard: {
    maxWidth: 300,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: Radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  locateButton: {
    position: 'absolute',
    right: Spacing.four,
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    zIndex: 2,
  },
  mapPanel: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    borderWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: 0,
    paddingTop: 8,
    overflow: 'hidden',
  },
  handle: {
    alignSelf: 'center',
    width: 42,
    height: 4,
    borderRadius: Radius.full,
    marginBottom: 8,
  },
  panelHeader: {
    paddingHorizontal: Spacing.four,
    paddingBottom: Spacing.one,
    gap: 2,
  },
  panelTitle: {
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  stopList: { paddingHorizontal: Spacing.four, paddingBottom: Spacing.four },
  stopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingVertical: 9,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  stopThumb: {
    width: 64,
    height: 58,
    borderRadius: 15,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stopNumber: {
    position: 'absolute',
    top: 4,
    left: 4,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 4,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stopNumberText: { fontSize: 11, lineHeight: 14, fontWeight: '800' },
  stopCopy: { flex: 1, minWidth: 0, gap: 2 },
  stopTitle: { fontSize: 15, lineHeight: 20 },
  emptyListText: { paddingVertical: Spacing.three },
  listPanel: {
    flex: 1,
    marginHorizontal: Spacing.three,
    marginBottom: Spacing.two,
    borderRadius: 28,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    paddingTop: Spacing.three,
  },
  sheetDistanceRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  searchRow: { flexDirection: 'row', gap: Spacing.two },
  searchInput: {
    flex: 1,
    minHeight: 44,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    fontSize: 15,
  },
  findBtn: {
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.three,
    justifyContent: 'center',
    minHeight: 44,
  },
  resultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingVertical: Spacing.two,
    minHeight: 52,
  },
  resultCopy: { flex: 1, minWidth: 0, gap: 2 },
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
  pressed: { opacity: 0.78 },
});
