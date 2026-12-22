import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useIsFocused, useRouter } from 'expo-router';
import { useMemo, useState, type ComponentProps } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BRAND_COLORS, isDestination, UI_MESSAGES, type TripCoverCredit } from '@travel-board/shared';

import { Avatar } from '@/components/avatar';
import { BoardComments } from '@/components/board-comments';
import { BoardReportSheet } from '@/components/board/board-report-sheet';
import { BoardShareSheet } from '@/components/board/board-share-sheet';
import { TravelPhotoCredit } from '@/components/board/workspace-controls';
import { boardCoverPlaceholder } from '@/constants/board-cover';
import { EXPERIENCE_IMAGES } from '@/constants/experience-images';
import { ThemedText } from '@/components/themed-text';
import { Ionicons } from '@/components/ui/brand-icons';
import { ActionRow } from '@/components/ui/action-row';
import { AppSheet } from '@/components/ui/app-sheet';
import { EmptySection } from '@/components/ui/empty-section';
import { IconButton } from '@/components/ui/icon-button';
import { Chip, PillButton } from '@/components/ui/pill-button';
import { LoadingSection } from '@/components/ui/loading-section';
import { MaxContentWidth, Radius, Shadows, Spacing } from '@/constants/theme';
import { useReactionsMap, useToggleReaction } from '@/hooks/use-reactions';
import { useTheme } from '@/hooks/use-theme';
import { api, ApiError } from '@/lib/api';
import { useAuthStore } from '@/lib/auth-store';
import type { BoardItem } from '@/lib/board-types';
import { formatStraightLineDistance, straightLineDistanceMeters } from '@/lib/board-display';
import { queryKeys } from '@/lib/query-keys';
import { useToastStore } from '@/lib/toast-store';

const HEART = '❤️';

function placeCategory(place: BoardItem): string {
  return place.placeCategory?.trim() || 'Other';
}

export function BoardOverviewScreen({ id }: { id: string }) {
  const theme = useTheme();
  const router = useRouter();
  const queryClient = useQueryClient();
  const focused = useIsFocused();
  const { width } = useWindowDimensions();
  const viewer = useAuthStore((state) => state.user);
  const viewerId = viewer?.id;
  const showToast = useToastStore((state) => state.showToast);

  const brand = theme.accent;
  const onBrand = BRAND_COLORS.charcoal;
  const pageBackground = theme.background;

  const [credit, setCredit] = useState<TripCoverCredit | null>(null);
  const [sharing, setSharing] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [categoriesOpen, setCategoriesOpen] = useState(false);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [slideIndex, setSlideIndex] = useState(0);
  const [sliderWidth, setSliderWidth] = useState(0);
  const [saveOverride, setSaveOverride] = useState<{ saved: boolean } | null>(null);

  const query = useQuery({
    queryKey: queryKeys.board(id),
    queryFn: () => api.getBoard(id),
    enabled: Boolean(id) && focused,
    staleTime: 0,
    refetchOnMount: 'always',
  });
  const board = query.data;

  const commentsQuery = useQuery({
    queryKey: queryKeys.comments(id),
    queryFn: () => api.listComments(id, 50, 0),
    enabled: Boolean(id) && Boolean(board),
    staleTime: 30_000,
  });
  const commentTotal = commentsQuery.data?.total ?? 0;

  const places = useMemo(() => {
    if (!board) return [];
    return board.sections
      .flatMap((section) => section.items.filter(isDestination))
      .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
  }, [board]);

  const placeIds = useMemo(() => places.map((place) => place.id), [places]);
  const reactionsQuery = useReactionsMap('ITEM', placeIds);
  const reactions = reactionsQuery.data ?? {};
  const toggleReaction = useToggleReaction('ITEM');

  const sliderImages = useMemo(() => {
    const urls = [board?.coverImageUrl, ...places.map((place) => place.imageUrl)].filter(
      (url): url is string => Boolean(url),
    );
    return [...new Set(urls)].slice(0, 8);
  }, [board?.coverImageUrl, places]);

  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const place of places) {
      const key = placeCategory(place);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return [...counts.entries()].sort(
      (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
    );
  }, [places]);

  const activeCategory =
    categoryFilter !== 'All' && categoryCounts.some(([name]) => name === categoryFilter)
      ? categoryFilter
      : 'All';

  const filteredPlaces = useMemo(
    () =>
      activeCategory === 'All'
        ? places
        : places.filter((place) => placeCategory(place) === activeCategory),
    [activeCategory, places],
  );

  const orderedLegDistances = useMemo(() => {
    const distances = new Map<string, number | null>();
    let previous: BoardItem | null = null;
    for (const place of places) {
      const distance =
        previous &&
        previous.lat != null &&
        previous.lng != null &&
        place.lat != null &&
        place.lng != null
          ? straightLineDistanceMeters(
              { latitude: previous.lat, longitude: previous.lng },
              { latitude: place.lat, longitude: place.lng },
            )
          : null;
      distances.set(place.id, distance);
      previous = place;
    }
    return distances;
  }, [places]);

  const visibleCategories = useMemo(() => {
    const top = categoryCounts.slice(0, 3);
    if (
      activeCategory !== 'All' &&
      !top.some(([name]) => name === activeCategory)
    ) {
      top.push([activeCategory, categoryCounts.find(([name]) => name === activeCategory)?.[1] ?? 0]);
    }
    return top;
  }, [activeCategory, categoryCounts]);

  const saved = saveOverride?.saved ?? board?.saved ?? false;

  const redirectToSignIn = () => router.push('/(auth)/sign-in');
  const requireAuth = () => {
    if (viewerId) return true;
    redirectToSignIn();
    return false;
  };

  const copy = useMutation({
    mutationFn: () => api.copyBoard(id),
    onSuccess: async (created) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.boards.mine() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.boards.all() }),
      ]);
      router.push({ pathname: '/board/[id]', params: { id: created.id, entry: 'editor' } });
    },
    onError: (error) => {
      if (error instanceof ApiError && error.status === 401) return redirectToSignIn();
      showToast(
        error instanceof ApiError ? error.message : UI_MESSAGES.COMMON.GENERIC_ERROR,
        'error',
      );
    },
  });

  const saveMutation = useMutation({
    mutationFn: () => api.toggleBoardSave(id),
    onMutate: () => {
      const previous = saved;
      setSaveOverride({ saved: !previous });
      return { previous };
    },
    onError: (error, _variables, context) => {
      setSaveOverride({ saved: context?.previous ?? false });
      if (error instanceof ApiError && error.status === 401) return redirectToSignIn();
      showToast(
        error instanceof ApiError ? error.message : UI_MESSAGES.COMMON.GENERIC_ERROR,
        'error',
      );
    },
    onSettled: () => {
      setSaveOverride(null);
      void queryClient.invalidateQueries({ queryKey: queryKeys.board(id) });
    },
  });

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)');
  };

  const open = (workspace: 'board' | 'itinerary' | 'budget' | 'map' = 'board') =>
    router.push({ pathname: '/board/[id]', params: { id, entry: 'editor', workspace } });

  const openPlace = (place: BoardItem) => {
    if (place.placeId) {
      router.push({ pathname: '/catalog', params: { place: place.placeId } });
      return;
    }
    open('itinerary');
  };

  const handlePrimary = () => {
    if (!board) return;
    if (board.role && !board.completedAt) {
      open('board');
      return;
    }
    if (requireAuth()) copy.mutate();
  };

  const handleSave = () => {
    if (!board || saveMutation.isPending) return;
    if (requireAuth()) saveMutation.mutate();
  };

  const handleReaction = (place: BoardItem) => {
    if (!requireAuth()) return;
    toggleReaction.mutate(
      { targetId: place.id, emoji: HEART },
      {
        onError: (error) =>
          showToast(
            error instanceof ApiError ? error.message : UI_MESSAGES.COMMON.GENERIC_ERROR,
            'error',
          ),
      },
    );
  };

  const reactionCount = (placeId: string) =>
    (reactions[placeId]?.counts ?? []).reduce((sum, item) => sum + item.count, 0);

  const slideWidth = sliderWidth || Math.max(1, Math.min(width, MaxContentWidth) - Spacing.four * 2);

  const handleSliderScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const measured = event.nativeEvent.layoutMeasurement.width;
    if (measured <= 0) return;
    const next = Math.max(0, Math.min(sliderImages.length - 1, Math.round(event.nativeEvent.contentOffset.x / measured)));
    setSlideIndex((current) => (current === next ? current : next));
  };

  const backIcon = Platform.OS === 'android' ? 'arrow-back' : 'chevron-back';
  const collaborators = board ? Math.max(0, board.memberCount - 1) : 0;
  const canOpen = Boolean(board?.role);
  const primaryLabel = board
    ? canOpen && !board.completedAt
      ? 'Open editor'
      : 'Add to my boards'
    : '';

  const topBar = (
    <View style={styles.topBar}>
      <IconButton
        icon={backIcon}
        label="Go back"
        onPress={goBack}
        size={42}
        backgroundColor={theme.surfaceCard}
        style={[styles.topButton, { borderColor: theme.borderSubtle }]}
      />
      <View style={styles.topBarSpacer} />
      {board ? (
        <>
          <PillButton
            compact
            variant="secondary"
            label="Share"
            leadingIcon={<Ionicons name="share-outline" size={17} color={theme.text} />}
            onPress={() => setSharing(true)}
            style={{ borderWidth: 1, borderColor: theme.borderSubtle }}
          />
          <IconButton
            icon="ellipsis-horizontal"
            label="More options"
            onPress={() => setMoreOpen(true)}
            size={42}
            backgroundColor={theme.surfaceCard}
            style={[styles.topButton, { borderColor: theme.borderSubtle }]}
          />
        </>
      ) : null}
    </View>
  );

  return (
    <SafeAreaView
      edges={['top', 'left', 'right', 'bottom']}
      style={[styles.screen, { backgroundColor: pageBackground }]}
    >
      {topBar}
      {query.isPending ? (
        <View style={styles.stateWrap}>
          <LoadingSection for="board" />
        </View>
      ) : query.isError || !board ? (
        <View style={styles.stateWrap}>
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
      ) : (
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.column}>
            {/* Top photo slider */}
            <View
              style={[styles.sliderFrame, { backgroundColor: theme.backgroundElement }]}
              onLayout={(event) => {
                const next = Math.round(event.nativeEvent.layout.width);
                if (next > 0 && Math.abs(next - sliderWidth) > 1) setSliderWidth(next);
              }}
            >
              {sliderImages.length > 0 ? (
                <ScrollView
                  horizontal
                  pagingEnabled
                  showsHorizontalScrollIndicator={false}
                  decelerationRate="fast"
                  snapToInterval={slideWidth || undefined}
                  snapToAlignment="start"
                  scrollEventThrottle={16}
                  onScroll={handleSliderScroll}
                  onMomentumScrollEnd={handleSliderScroll}
                >
                  {sliderImages.map((uri, index) => (
                    <Image
                      key={`${uri}-${index}`}
                      source={{ uri }}
                      style={[styles.slideImage, { width: slideWidth }]}
                      contentFit="cover"
                      transition={160}
                      recyclingKey={uri}
                    />
                  ))}
                </ScrollView>
              ) : (
                <Image
                  source={board.experienceType ? EXPERIENCE_IMAGES[board.experienceType] : boardCoverPlaceholder}
                  style={[styles.slideImage, { width: slideWidth }]}
                  contentFit="cover"
                />
              )}

              {sliderImages.length > 0 ? (
                <View style={styles.sliderCount} pointerEvents="none">
                  <ThemedText style={styles.sliderCountText}>
                    {Math.min(slideIndex + 1, sliderImages.length)}/{sliderImages.length}
                  </ThemedText>
                </View>
              ) : null}

              {board.coverCredit ? (
                <IconButton
                  icon="information-circle-outline"
                  label="Cover photo credit"
                  onPress={() => setCredit(board.coverCredit ?? null)}
                  size={34}
                  color="#FFFFFF"
                  backgroundColor="rgba(0,0,0,0.45)"
                  style={styles.creditButton}
                />
              ) : null}
            </View>

            {/* Title + description */}
            <View style={styles.titleBlock}>
              <ThemedText style={styles.title}>{board.title}</ThemedText>
              {board.description ? (
                <ThemedText type="small" themeColor="textSecondary" style={styles.description}>
                  {board.description}
                </ThemedText>
              ) : null}
            </View>

            {/* Creator + collaborator count */}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`View ${board.owner.name} profile`}
              onPress={() => router.push(`/user/${board.owner.id}`)}
              style={({ pressed }) => [styles.creatorRow, pressed && styles.pressed]}
            >
              <View style={styles.avatarStack}>
                <View style={[styles.avatarRing, { borderColor: pageBackground }]}>
                  <Avatar uri={board.owner.avatarUrl} name={board.owner.name} size={34} />
                </View>
                {collaborators > 0 ? (
                  <View
                    style={[
                      styles.collaboratorBadge,
                      { backgroundColor: brand, borderColor: pageBackground },
                    ]}
                  >
                    <ThemedText style={[styles.collaboratorBadgeText, { color: onBrand }]}>
                      +{collaborators}
                    </ThemedText>
                  </View>
                ) : null}
              </View>
              <ThemedText type="small" numberOfLines={1} style={styles.creatorText}>
                <ThemedText type="smallBold">{board.owner.name}</ThemedText>
                {collaborators > 0
                  ? ` + ${collaborators} collaborator${collaborators === 1 ? '' : 's'}`
                  : ' · Curator'}
              </ThemedText>
            </Pressable>

            {/* Primary + save actions */}
            <View style={styles.actionsRow}>
              <PillButton
                label={primaryLabel}
                onPress={handlePrimary}
                loading={copy.isPending && !canOpen}
                backgroundColor={brand}
                textColor={onBrand}
                leadingIcon={
                  <Ionicons
                    name={canOpen && !board.completedAt ? 'create-outline' : 'add-circle-outline'}
                    size={19}
                    color={onBrand}
                  />
                }
                style={[styles.primaryAction, Shadows.fab]}
              />
              <PillButton
                label={saved ? 'Saved' : 'Save'}
                onPress={handleSave}
                loading={saveMutation.isPending}
                variant="secondary"
                backgroundColor={theme.surfaceCard}
                textColor={theme.text}
                leadingIcon={
                  <Ionicons
                    name={saved ? 'bookmark' : 'bookmark-outline'}
                    size={18}
                    color={saved ? brand : theme.text}
                  />
                }
                style={[styles.saveAction, { borderColor: theme.borderSubtle }]}
              />
            </View>

            {/* Quick facts */}
            <View style={styles.factsRow}>
              <FactPill
                icon="location-outline"
                label={`${places.length} ${places.length === 1 ? 'place' : 'places'}`}
              />
              <FactPill
                icon="people-outline"
                label={`${board.memberCount} ${board.memberCount === 1 ? 'traveler' : 'collaborators'}`}
              />
            </View>

            {/* Clear secondary actions */}
            <View style={styles.utilityRow}>
              <PillButton
                compact
                variant="secondary"
                label="Open map"
                leadingIcon={<Ionicons name="map-outline" size={16} color={theme.text} />}
                onPress={() =>
                  router.push({ pathname: '/board/[id]/map', params: { id: board.id } })
                }
                style={styles.utilityButton}
              />
              <PillButton
                compact
                variant="secondary"
                label={commentTotal > 0 ? `Comments (${commentTotal})` : 'Comments'}
                leadingIcon={<Ionicons name="chatbubble-outline" size={16} color={theme.text} />}
                onPress={() => setCommentsOpen(true)}
                style={styles.utilityButton}
              />
            </View>

            {/* Category filters */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filterRow}
            >
              <Chip
                label={`All (${places.length})`}
                active={activeCategory === 'All'}
                accent={brand}
                onAccent={onBrand}
                onPress={() => setCategoryFilter('All')}
              />
              {visibleCategories.map(([name, count]) => (
                <Chip
                  key={name}
                  label={`${name} (${count})`}
                  active={activeCategory === name}
                  accent={brand}
                  onAccent={onBrand}
                  onPress={() => setCategoryFilter(name)}
                />
              ))}
              <Chip
                label="All categories"
                active={false}
                onPress={() => setCategoriesOpen(true)}
              />
            </ScrollView>

            {/* Places */}
            {filteredPlaces.length > 0 ? (
              <View style={styles.places}>
                {filteredPlaces.map((place) => {
                  const liked = reactions[place.id]?.mine.includes(HEART) ?? false;
                  const count = reactionCount(place.id);
                  const description =
                    place.description?.trim() ||
                    [place.visit?.city, place.visit?.country].filter(Boolean).join(', ');
                  const legLabel = formatStraightLineDistance(
                    orderedLegDistances.get(place.id),
                  );
                  return (
                    <Pressable
                      key={place.id}
                      accessibilityRole="button"
                      accessibilityLabel={`Open ${place.title}`}
                      onPress={() => openPlace(place)}
                      style={({ pressed }) => [
                        styles.placeCard,
                        { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle },
                        styles.placeShadow,
                        pressed && styles.pressed,
                      ]}
                    >
                      <View style={[styles.placeImageWrap, { backgroundColor: theme.backgroundElement }]}>
                        {place.imageUrl ? (
                          <Image
                            source={{ uri: place.imageUrl }}
                            style={StyleSheet.absoluteFill}
                            contentFit="cover"
                            transition={160}
                            recyclingKey={place.imageUrl}
                          />
                        ) : (
                          <Ionicons
                            name="location-outline"
                            size={24}
                            color={theme.textSecondary}
                          />
                        )}
                      </View>
                      <View style={styles.placeBody}>
                        <View style={styles.placeHeading}>
                          <Ionicons name="location-sharp" size={16} color={brand} />
                          <ThemedText style={styles.placeTitle} numberOfLines={1}>
                            {place.title}
                          </ThemedText>
                        </View>
                        {description ? (
                          <ThemedText
                            type="small"
                            themeColor="textSecondary"
                            numberOfLines={2}
                            style={styles.placeDescription}
                          >
                            {description}
                          </ThemedText>
                        ) : null}

                        {legLabel ? (
                          <View
                            style={styles.distanceRow}
                            accessibilityLabel={`${legLabel} straight-line from previous stop`}
                          >
                            <Ionicons
                              name="navigate-outline"
                              size={13}
                              color={theme.textSecondary}
                            />
                            <ThemedText
                              type="small"
                              themeColor="textSecondary"
                              numberOfLines={1}
                            >
                              {legLabel} from previous stop
                            </ThemedText>
                          </View>
                        ) : null}

                        <PlacePhotoStrip placeId={place.placeId} fallback={place.imageUrl} />

                        <View style={styles.placeActions}>
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={
                              liked ? 'Remove like' : 'Like this place'
                            }
                            accessibilityState={{ selected: liked }}
                            hitSlop={8}
                            onPress={(event) => {
                              event.stopPropagation();
                              handleReaction(place);
                            }}
                            style={({ pressed }) => [styles.placeAction, pressed && styles.pressed]}
                          >
                            <Ionicons
                              name={liked ? 'heart' : 'heart-outline'}
                              size={19}
                              color={liked ? brand : theme.textSecondary}
                            />
                            <ThemedText
                              type="smallBold"
                              style={{ color: liked ? brand : theme.textSecondary }}
                            >
                              {liked ? 'Liked' : 'Like'} · {count}
                            </ThemedText>
                          </Pressable>
                          <View style={styles.placeActionSpacer} />
                          <ThemedText type="smallBold" themeColor="textSecondary">View place</ThemedText>
                          <Ionicons name="chevron-forward" size={17} color={theme.textSecondary} />
                        </View>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            ) : (
              <View style={[styles.emptyCard, { borderColor: theme.borderSubtle }]}>
                <Ionicons name="location-outline" size={26} color={theme.textSecondary} />
                <ThemedText type="small" themeColor="textSecondary" style={styles.centerText}>
                  {activeCategory === 'All'
                    ? 'No places in this scoutboard yet.'
                    : `No places in ${activeCategory} yet.`}
                </ThemedText>
              </View>
            )}
          </View>
        </ScrollView>
      )}

      {credit ? <TravelPhotoCredit credit={credit} close={() => setCredit(null)} /> : null}
      {sharing && board ? (
        <BoardShareSheet id={id} title={board.title} onClose={() => setSharing(false)} />
      ) : null}
      {reportOpen && board ? (
        <BoardReportSheet boardId={board.id} onClose={() => setReportOpen(false)} />
      ) : null}

      {categoriesOpen && board ? (
        <AppSheet title="Filter places" onClose={() => setCategoriesOpen(false)}>
          <View style={styles.sheetChips}>
            <Chip
              label={`All (${places.length})`}
              active={activeCategory === 'All'}
              accent={brand}
              onAccent={onBrand}
              onPress={() => {
                setCategoryFilter('All');
                setCategoriesOpen(false);
              }}
            />
            {categoryCounts.map(([name, count]) => (
              <Chip
                key={name}
                label={`${name} (${count})`}
                active={activeCategory === name}
                accent={brand}
                onAccent={onBrand}
                onPress={() => {
                  setCategoryFilter(name);
                  setCategoriesOpen(false);
                }}
              />
            ))}
          </View>
        </AppSheet>
      ) : null}

      {moreOpen && board ? (
        <AppSheet title="Board options" onClose={() => setMoreOpen(false)}>
          <View style={styles.sheetActions}>
            {canOpen && !board.completedAt ? (
              <ActionRow
                icon="create-outline"
                label="Open editor"
                description="Add days, places and notes"
                onPress={() => {
                  setMoreOpen(false);
                  open('board');
                }}
              />
            ) : null}
            {canOpen ? (
              <ActionRow
                icon="settings-outline"
                label="Edit board details"
                description="Change title, cover, destination and dates"
                onPress={() => {
                  setMoreOpen(false);
                  router.push({ pathname: '/board/edit', params: { id: board.id } });
                }}
              />
            ) : (
              <ActionRow
                icon="add-circle-outline"
                label={copy.isPending ? 'Copying board…' : 'Add to my boards'}
                description="Save an editable copy of this scoutboard"
                disabled={copy.isPending}
                onPress={() => {
                  setMoreOpen(false);
                  handlePrimary();
                }}
              />
            )}
            {board.coverCredit ? (
              <ActionRow
                icon="information-circle-outline"
                label="Cover photo credit"
                description="See where the cover photo comes from"
                onPress={() => {
                  setMoreOpen(false);
                  setCredit(board.coverCredit ?? null);
                }}
              />
            ) : null}
            {viewerId && viewerId !== board.ownerId ? (
              <ActionRow
                icon="flag-outline"
                label="Report scoutboard"
                description="Tell us if this board breaks the rules"
                danger
                onPress={() => {
                  setMoreOpen(false);
                  setReportOpen(true);
                }}
              />
            ) : null}
          </View>
        </AppSheet>
      ) : null}

      {commentsOpen && board ? (
        <AppSheet
          expanded
          title={commentTotal > 0 ? `Comments (${commentTotal})` : 'Comments'}
          onClose={() => setCommentsOpen(false)}
        >
          <BoardComments boardId={board.id} />
        </AppSheet>
      ) : null}
    </SafeAreaView>
  );
}

function FactPill({
  icon,
  label,
  onPress,
}: {
  icon: ComponentProps<typeof Ionicons>['name'];
  label: string;
  onPress?: () => void;
}) {
  const theme = useTheme();
  const body = (
    <>
      <Ionicons name={icon} size={15} color={theme.textSecondary} />
      <ThemedText type="smallBold" themeColor="textSecondary">
        {label}
      </ThemedText>
    </>
  );
  const style = [
    styles.factPill,
    { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle },
  ];
  if (!onPress) return <View style={style}>{body}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [style, pressed && styles.pressed]}
    >
      {body}
    </Pressable>
  );
}

function PlacePhotoStrip({
  placeId,
  fallback,
}: {
  placeId: string | null;
  fallback: string | null;
}) {
  const theme = useTheme();
  const photosQuery = useQuery({
    queryKey: ['catalog-photos', placeId],
    queryFn: ({ signal }) => api.getCatalogPhotos(placeId ?? '', signal),
    enabled: Boolean(placeId),
    staleTime: 5 * 60_000,
    retry: false,
  });

  const urls = useMemo(() => {
    const fetched = (photosQuery.data ?? []).map((photo) => photo.publicUrl);
    const combined = [...fetched];
    if (fallback && !combined.includes(fallback)) combined.unshift(fallback);
    return [...new Set(combined)].slice(0, 3);
  }, [fallback, photosQuery.data]);

  const total = Math.max(photosQuery.data?.length ?? 0, urls.length);
  if (urls.length === 0) return null;

  return (
    <View style={styles.thumbStrip}>
      {urls.map((uri, index) => (
        <View
          key={`${uri}-${index}`}
          style={[styles.thumb, { backgroundColor: theme.backgroundElement }]}
        >
          <Image
            source={{ uri }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            transition={120}
            recyclingKey={uri}
          />
          {index === urls.length - 1 && total > urls.length ? (
            <View style={styles.thumbMore}>
              <ThemedText style={styles.thumbMoreText}>+{total - urls.length}</ThemedText>
            </View>
          ) : null}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  topBar: {
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.three,
  },
  topBarSpacer: { flex: 1 },
  topButton: {
    borderWidth: StyleSheet.hairlineWidth,
    ...Shadows.card,
  },
  stateWrap: { flex: 1, padding: Spacing.four, justifyContent: 'center' },
  scrollContent: { alignItems: 'center', paddingBottom: Spacing.six + Spacing.four },
  column: {
    width: '100%',
    maxWidth: MaxContentWidth,
    paddingHorizontal: Spacing.four,
    gap: Spacing.three,
  },
  sliderFrame: {
    width: '100%',
    height: 238,
    borderRadius: 26,
    overflow: 'hidden',
    ...Shadows.card,
  },
  slideImage: { height: 238 },
  sliderCount: {
    position: 'absolute',
    right: 12,
    bottom: 12,
    minWidth: 46,
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radius.full,
    backgroundColor: 'rgba(17, 17, 17, 0.62)',
  },
  sliderCountText: {
    color: '#FFFFFF',
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
  },
  creditButton: {
    position: 'absolute',
    left: 12,
    bottom: 12,
  },
  titleBlock: { gap: Spacing.one, paddingTop: Spacing.one },
  title: {
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '800',
    letterSpacing: -0.7,
  },
  description: { fontSize: 14, lineHeight: 21 },
  creatorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  avatarStack: { flexDirection: 'row', alignItems: 'center' },
  avatarRing: {
    borderRadius: 20,
    borderWidth: 2,
    padding: 1,
  },
  collaboratorBadge: {
    minWidth: 27,
    height: 27,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: -9,
    borderWidth: 2,
    paddingHorizontal: 4,
  },
  collaboratorBadgeText: { fontSize: 10, lineHeight: 13, fontWeight: '800' },
  creatorText: { flex: 1 },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  primaryAction: { flex: 1, minHeight: 52 },
  saveAction: {
    minHeight: 52,
    borderWidth: 1,
    paddingHorizontal: Spacing.four,
  },
  factsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  utilityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    flexWrap: 'wrap',
  },
  utilityButton: {
    flex: 1,
    minWidth: 130,
    borderWidth: 1,
  },
  factPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 36,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.full,
    borderWidth: 1,
  },
  placeShadow: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.09,
    shadowRadius: 10,
    elevation: 2,
  },
  filterRow: {
    gap: Spacing.two,
    paddingVertical: Spacing.one,
    paddingRight: Spacing.two,
  },
  places: { gap: Spacing.three },
  placeCard: {
    flexDirection: 'row',
    gap: Spacing.three,
    padding: 10,
    borderRadius: 24,
    borderWidth: 1.2,
  },
  placeImageWrap: {
    width: 132,
    height: 154,
    borderRadius: 19,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  placeBody: {
    flex: 1,
    minWidth: 0,
    paddingVertical: 2,
    gap: 6,
  },
  placeHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  placeTitle: {
    flex: 1,
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  placeDescription: { lineHeight: 18 },
  distanceRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  thumbStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  thumb: {
    width: 48,
    height: 38,
    borderRadius: 10,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbMore: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(17, 17, 17, 0.52)',
  },
  thumbMoreText: {
    color: '#FFFFFF',
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '800',
  },
  placeActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    marginTop: 'auto',
    paddingTop: 2,
  },
  placeAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 28,
  },
  placeActionSpacer: { flex: 1 },
  emptyCard: {
    alignItems: 'center',
    gap: Spacing.two,
    padding: Spacing.five,
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    borderStyle: 'dashed',
  },
  centerText: { textAlign: 'center' },
  sheetChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  sheetActions: { gap: Spacing.two },
  pressed: { opacity: 0.78 },
});
