import { LoadingSection } from '@/components/ui/loading-section';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import * as Location from 'expo-location';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { UI_MESSAGES, type ExperiencePost } from '@travel-board/shared';

import { Avatar } from '@/components/avatar';
import { AddToBoardModal } from '@/components/board/add-place-to-board';
import { BoardCard, type BoardCardModel } from '@/components/board-card';
import { ExploreFilterSheet } from '@/components/discovery/place-filter-sheet';
import { PlacePhotoCard } from '@/components/discovery/place-photo-card';
import { ExperienceCard } from '@/components/experiences/experience-card';
import { ThemedText } from '@/components/themed-text';
import { IconButton } from '@/components/ui/icon-button';
import { PillButton } from '@/components/ui/pill-button';
import { EmptySection } from '@/components/ui/empty-section';
import { BottomTabInset, Spacing } from '@/constants/theme';
import { useResolvedScheme, useTheme } from '@/hooks/use-theme';
import { api, asPlaceResult, placeCredit } from '@/lib/api';
import { useDeviceLocationStore } from '@/lib/device-location';
import { queryKeys } from '@/lib/query-keys';
import { hapticFeedback } from '@/lib/haptics';
import {
  DEFAULT_EXPLORE_FILTERS,
  boardMatchesVibe,
  boardText,
  cityFromHomeBase,
  experienceMatchesVibe,
  experienceText,
  interestScore,
  matchesCity,
  placeMatchesVibe,
  placeText,
  vibeById,
  type ExploreFilters,
} from '@/lib/explore-filters';
import { useToastStore } from '@/lib/toast-store';
import type { CatalogPlace, FeedItem } from '@/lib/types';

type FeedEntry =
  | { kind: 'place'; key: string; place: CatalogPlace }
  | { kind: 'experience'; key: string; post: ExperiencePost }
  | { kind: 'board'; key: string; board: FeedItem };

const PAGE_SIZE = 20;
const BOARD_PAGE_SIZE = 50;
const EXPERIENCE_PAGE_SIZE = 12;
const NEARBY_RADIUS_M = 30_000;

function byScoreThenIndex<T>(items: T[], score: (item: T) => number): T[] {
  return items
    .map((item, index) => ({ item, index, score: score(item) }))
    .sort((left, right) => right.score - left.score || left.index - right.index)
    .map((entry) => entry.item);
}

function interleave(groups: FeedEntry[][]): FeedEntry[] {
  const max = groups.reduce((top, group) => Math.max(top, group.length), 0);
  const out: FeedEntry[] = [];
  for (let index = 0; index < max; index += 1) {
    for (const group of groups) {
      const entry = group[index];
      if (entry) out.push(entry);
    }
  }
  return out;
}

function boardCardModel(board: FeedItem, compact: boolean): BoardCardModel {
  return {
    id: board.id,
    coverImageUrl: board.coverImageUrl,
    title: board.title,
    destination: board.destination,
    badge: board.category?.name ?? null,
    aspectRatio: compact ? 0.82 : 1.55,
  };
}

export default function HomeScreen() {
  const theme = useTheme();
  const dark = useResolvedScheme() === 'dark';
  const router = useRouter();
  const showToast = useToastStore((state) => state.showToast);
  const storedLocation = useDeviceLocationStore((state) => state.location);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [filters, setFilters] = useState<ExploreFilters>(DEFAULT_EXPLORE_FILTERS);
  const [whereTouched, setWhereTouched] = useState(false);
  const [pickedCoords, setPickedCoords] = useState<{
    latitude: number;
    longitude: number;
  } | null>(null);
  const [pickedCity, setPickedCity] = useState<string | null>(null);
  const coords = useMemo(
    () =>
      pickedCoords ??
      (storedLocation
        ? { latitude: storedLocation.latitude, longitude: storedLocation.longitude }
        : null),
    [pickedCoords, storedLocation],
  );
  const nearbyCity = pickedCity ?? storedLocation?.city ?? null;
  const activeFilters = useMemo<ExploreFilters>(
    () =>
      !whereTouched && filters.where === 'anywhere' && storedLocation
        ? { ...filters, where: 'nearby' }
        : filters,
    [filters, storedLocation, whereTouched],
  );
  const [grid, setGrid] = useState(false);
  const [saving, setSaving] = useState<CatalogPlace | null>(null);
  const meQuery = useQuery({ queryKey: queryKeys.me(), queryFn: api.me });
  const me = meQuery.data?.user;
  const homeBase = me?.homeBase?.trim() ?? '';
  const interests = useMemo(() => me?.onboardingInterests ?? [], [me?.onboardingInterests]);
  const unread = useQuery({ queryKey: queryKeys.unreadNotifications(), queryFn: api.getUnreadNotificationCount }).data?.unreadCount ?? 0;

  const resolveNearby = useCallback(async () => {
    if (coords) return coords;
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') return null;
      const position =
        (await Location.getLastKnownPositionAsync({})) ??
        (await Location.getCurrentPositionAsync({}));
      const next = {
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
      };
      setPickedCoords(next);
      try {
        const places = await Location.reverseGeocodeAsync(next);
        const place = places[0];
        const city = place?.city ?? place?.subregion ?? place?.region ?? null;
        if (city) setPickedCity(city);
      } catch {
        // Reverse geocoding is optional — coordinates still drive nearby places.
      }
      return next;
    } catch {
      return null;
    }
  }, [coords]);

  const handleApplyFilters = async (next: ExploreFilters) => {
    if (next.where === 'nearby' && !coords) {
      const fix = await resolveNearby();
      if (!fix) showToast(UI_MESSAGES.BOARDS.LOCATION_PERMISSION_NEEDED, 'error');
    }
    setWhereTouched(true);
    setFilters(next);
    setFiltersOpen(false);
  };

  const vibe = vibeById(activeFilters.vibe);
  const nearbyActive = activeFilters.where === 'nearby' && coords != null;
  const homeCity = cityFromHomeBase(homeBase);
  const localCity = activeFilters.where === 'my-city' ? homeCity : activeFilters.where === 'nearby' ? nearbyCity ?? '' : '';

  const placeQueryText = useMemo(() => {
    const base = vibe ? vibe.query : 'popular attractions';
    if (activeFilters.where === 'my-city' && homeBase) return `${base} in ${homeBase}`;
    if (nearbyActive) return `${base} near me`;
    return `${base} in India`;
  }, [activeFilters.where, homeBase, nearbyActive, vibe]);

  const places = useInfiniteQuery({
    queryKey: [
      'catalog',
      'inspiration',
      placeQueryText,
      nearbyActive ? coords?.latitude : null,
      nearbyActive ? coords?.longitude : null,
    ],
    enabled: (meQuery.isSuccess || meQuery.isError) && activeFilters.showMe === 'all',
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam, signal }) => {
      const page = await api.discoverCatalogPlaces(
        placeQueryText,
        {
          maxResults: PAGE_SIZE,
          ...(pageParam ? { pageToken: pageParam } : {}),
          ...(nearbyActive && coords
            ? {
                latitude: coords.latitude,
                longitude: coords.longitude,
                radiusMeters: NEARBY_RADIUS_M,
              }
            : {}),
        },
        signal,
      );
      return { items: page.items, nextPageToken: page.nextPageToken };
    },
    getNextPageParam: (lastPage) => lastPage.nextPageToken ?? undefined,
    staleTime: 0,
    gcTime: 0,
  });

  const experiencesEnabled = activeFilters.showMe !== 'scoutboards';
  const experiences = useInfiniteQuery({
    queryKey: ['catalog', 'inspiration-experiences'],
    enabled: experiencesEnabled,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      api.getExperiences({ limit: EXPERIENCE_PAGE_SIZE, cursor: pageParam }, signal),
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    staleTime: 30_000,
  });

  const boardsEnabled = activeFilters.showMe !== 'experiences';
  const boardSort = activeFilters.sort === 'trending' ? 'trending' : 'newest';
  const boards = useInfiniteQuery({
    queryKey: ['catalog', 'inspiration-boards', boardSort],
    enabled: boardsEnabled,
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      api.getExplore(boardSort, BOARD_PAGE_SIZE, pageParam as number),
    getNextPageParam: (lastPage, allPages) =>
      lastPage.hasMore ? allPages.length * BOARD_PAGE_SIZE : undefined,
    staleTime: 30_000,
  });

  const allPlaces = useMemo(
    () => places.data?.pages.flatMap((page) => page.items) ?? [],
    [places.data],
  );
  const allExperiences = useMemo(
    () => experiences.data?.pages.flatMap((page) => page.items) ?? [],
    [experiences.data],
  );
  const allBoards = useMemo(
    () => boards.data?.pages.flatMap((page) => page.items) ?? [],
    [boards.data],
  );

  const visiblePlaces = useMemo(() => {
    if (activeFilters.showMe !== 'all') return [];
    let list = allPlaces;
    if (vibe) {
      const matched = list.filter((place) => placeMatchesVibe(place, vibe));
      if (matched.length > 0) list = matched;
    }
    if (activeFilters.sort === 'for-you') {
      return byScoreThenIndex(list, (place) => interestScore(placeText(place), interests));
    }
    if (activeFilters.sort === 'trending') {
      return byScoreThenIndex(
        list,
        (place) => (place.rating ?? 0) * Math.log10((place.userRatingCount ?? 0) + 10),
      );
    }
    return list;
  }, [activeFilters.showMe, activeFilters.sort, allPlaces, interests, vibe]);

  const visibleExperiences = useMemo(() => {
    if (!experiencesEnabled) return [];
    let list = allExperiences;
    if (vibe) list = list.filter((post) => experienceMatchesVibe(post, vibe));
    if (localCity) list = list.filter((post) => matchesCity(experienceText(post), localCity));
    if (activeFilters.sort === 'for-you') {
      return byScoreThenIndex(list, (post) => interestScore(experienceText(post), interests));
    }
    if (activeFilters.sort === 'trending') {
      return byScoreThenIndex(
        list,
        (post) => post.media.length * 2 + (post.highlights?.length ?? 0),
      );
    }
    return byScoreThenIndex(list, (post) => new Date(post.createdAt).getTime());
  }, [activeFilters.sort, allExperiences, experiencesEnabled, interests, localCity, vibe]);

  const visibleBoards = useMemo(() => {
    if (!boardsEnabled) return [];
    let list = allBoards;
    if (vibe) list = list.filter((board) => boardMatchesVibe(board, vibe));
    if (localCity) list = list.filter((board) => matchesCity(boardText(board), localCity));
    if (activeFilters.sort === 'for-you') {
      return byScoreThenIndex(list, (board) => interestScore(boardText(board), interests));
    }
    if (activeFilters.sort === 'latest') {
      return byScoreThenIndex(list, (board) => new Date(board.createdAt).getTime());
    }
    return list;
  }, [activeFilters.sort, allBoards, boardsEnabled, interests, localCity, vibe]);

  const entries = useMemo<FeedEntry[]>(() => {
    const placeEntries: FeedEntry[] = visiblePlaces.map((place) => ({
      kind: 'place',
      key: `place-${place.id}`,
      place,
    }));
    const experienceEntries: FeedEntry[] = visibleExperiences.map((post) => ({
      kind: 'experience',
      key: `experience-${post.id}`,
      post,
    }));
    const boardEntries: FeedEntry[] = visibleBoards.map((board) => ({
      kind: 'board',
      key: `board-${board.id}`,
      board,
    }));
    if (activeFilters.showMe === 'scoutboards') return boardEntries;
    if (activeFilters.showMe === 'experiences') return experienceEntries;
    return interleave([experienceEntries, boardEntries, placeEntries]);
  }, [activeFilters.showMe, visibleBoards, visibleExperiences, visiblePlaces]);

  const activeQueries = [
    ...(activeFilters.showMe === 'all' ? [places] : []),
    ...(experiencesEnabled ? [experiences] : []),
    ...(boardsEnabled ? [boards] : []),
  ];
  const loading = entries.length === 0 && activeQueries.some((query) => query.isLoading);
  const hasError = entries.length === 0 && activeQueries.some((query) => query.isError);
  const fetchingMore = activeQueries.some((query) => query.isFetchingNextPage);
  const refreshing = activeQueries.some((query) => query.isRefetching);

  const loadMore = () => {
    if (activeFilters.showMe === 'all' && places.hasNextPage && !places.isFetchingNextPage) {
      void places.fetchNextPage();
    }
    if (experiencesEnabled && experiences.hasNextPage && !experiences.isFetchingNextPage) {
      void experiences.fetchNextPage();
    }
    if (boardsEnabled && boards.hasNextPage && !boards.isFetchingNextPage) {
      void boards.fetchNextPage();
    }
  };

  const refresh = () => {
    if (activeFilters.showMe === 'all') void places.refetch();
    if (experiencesEnabled) void experiences.refetch();
    if (boardsEnabled) void boards.refetch();
  };

  const retry = () => {
    if (activeFilters.showMe === 'all' && places.isError) void places.refetch();
    if (experiencesEnabled && experiences.isError) void experiences.refetch();
    if (boardsEnabled && boards.isError) void boards.refetch();
  };

  const openPlaceDetails = (place: CatalogPlace) => {
    if (place.providerReference) {
      router.push({
        pathname: '/catalog',
        params: { provider: JSON.stringify(place.providerReference) },
      });
      return;
    }
    router.push({ pathname: '/catalog', params: { place: place.id } });
  };
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const firstName = me?.name.trim().split(/\s+/)[0];
  const wordmark = dark ? require('@/assets/brand/outscout-wordmark-white.png') : require('@/assets/brand/outscout-wordmark.png');

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top', 'left', 'right']}>
      <FlatList
        key={`${grid ? 'grid' : 'single'}-${activeFilters.showMe}`}
        numColumns={grid ? 2 : 1}
        columnWrapperStyle={grid ? styles.columns : undefined}
        data={entries}
        keyExtractor={(item) => item.key}
        contentContainerStyle={styles.list}
        showsVerticalScrollIndicator={false}
        onEndReached={loadMore}
        onEndReachedThreshold={0.6}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
        ListHeaderComponent={(
          <View style={styles.header}>
            <View style={styles.brandRow}>
              <Image source={wordmark} style={styles.logo} contentFit="contain" accessibilityLabel="Outscout" />
              <View style={styles.actions}>
                <View>
                  <IconButton icon={unread ? 'notifications' : 'notifications-outline'} label={unread ? `Notifications, ${unread} unread` : 'Notifications'} backgroundColor={theme.backgroundElement} onPress={() => router.push('/notifications')} />
                  {unread ? <View pointerEvents="none" style={[styles.unread, { backgroundColor: theme.primary }]} /> : null}
                </View>
                <Pressable accessibilityRole="button" accessibilityLabel="Profile" hitSlop={5} onPress={() => router.push('/(tabs)/profile')}>
                  <Avatar name={me?.name} uri={me?.avatarUrl} size={40} />
                </Pressable>
              </View>
            </View>
            <View style={styles.greeting}>
              <ThemedText type="subtitle" style={styles.greetingTitle} accessibilityRole="header">{greeting}{firstName ? `, ${firstName}` : ''}.</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">Find places worth a trip.</ThemedText>
            </View>
            <View style={styles.brandRow}>
              <ThemedText type="default" style={styles.heading} accessibilityRole="header">Inspirations</ThemedText>
              <View style={styles.actions}>
                <IconButton icon={grid ? 'square-outline' : 'grid-outline'} label={grid ? 'Show single cards' : 'Show two-column grid'}
                  onPress={() => { hapticFeedback('selection'); setGrid((value) => !value); }} />
                <IconButton icon="options-outline" label="Filter inspirations" onPress={() => setFiltersOpen(true)} />
              </View>
            </View>
          </View>
        )}
        renderItem={({ item }) => (
          <View style={grid ? styles.gridCell : styles.singleCell}>
            {item.kind === 'place' ? (
              <PlacePhotoCard
                title={item.place.name}
                detail={item.place.category.name}
                location={`${item.place.city.name}${item.place.region?.name ? `, ${item.place.region.name}` : ''}`}
                image={item.place.primaryImageUrl}
                credit={placeCredit(item.place)}
                heroEntityId={item.place.providerReference ? undefined : item.place.id}
                featured
                compact={grid}
                onPress={() => openPlaceDetails(item.place)}
                onSave={() => setSaving(item.place)}
              />
            ) : item.kind === 'experience' ? (
              <ExperienceCard post={item.post} compact={grid} />
            ) : (
              <BoardCard
                board={boardCardModel(item.board, grid)}
                onPress={() => router.push(`/board/${item.board.id}`)}
              />
            )}
          </View>
        )}
        ListEmptyComponent={hasError
          ? <PillButton variant="ghost" label="Retry inspirations" onPress={retry} />
          : loading ? <LoadingSection for={grid ? 'places' : 'feed'} grid={grid} />
            : (
              <EmptySection
                icon="search-outline"
                title="No matches yet"
                description="Try another filter combination."
                action="Reset filters"
                onAction={() => {
                  setWhereTouched(false);
                  setFilters({ ...DEFAULT_EXPLORE_FILTERS });
                }}
              />
            )}
        ListFooterComponent={fetchingMore
          ? <LoadingSection for="places" />
          : null}
      />
      <ExploreFilterSheet
        key={filtersOpen ? 'open' : 'closed'}
        visible={filtersOpen}
        filters={activeFilters}
        homeBase={homeBase}
        onApply={(next) => void handleApplyFilters(next)}
        onClose={() => setFiltersOpen(false)}
      />
      <AddToBoardModal visible={saving != null} place={saving ? asPlaceResult(saving) : null} onClose={() => setSaving(null)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  list: { paddingHorizontal: 14, paddingBottom: BottomTabInset + Spacing.four, gap: Spacing.three },
  columns: { gap: Spacing.three, justifyContent: 'space-between' },
  gridCell: { width: '48%', flexShrink: 1 },
  singleCell: { width: '100%' },
  header: { gap: Spacing.two, paddingTop: Spacing.one },
  brandRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  logo: { width: 106, height: 36 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  unread: { position: 'absolute', top: 7, right: 7, width: 8, height: 8, borderRadius: 4 },
  greeting: { gap: 2 },
  greetingTitle: { fontSize: 18, lineHeight: 24, letterSpacing: -0.2 },
  heading: { fontWeight: '800' },
});
