import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentProps } from 'react';
import {
  Linking,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  View,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';

import { AddToBoardModal } from '@/components/board/add-place-to-board';
import { PlaceReviews, PlaceWeather } from '@/components/catalog/place-planning';
import { ShareToChatSheet } from '@/components/chat/share-to-chat-sheet';
import { ScreenHeader } from '@/components/premium/screen-header';
import { ThemedText } from '@/components/themed-text';
import { Ionicons } from '@/components/ui/brand-icons';
import { EmptySection } from '@/components/ui/empty-section';
import { IconButton } from '@/components/ui/icon-button';
import { LoadingSection } from '@/components/ui/loading-section';
import { PillButton } from '@/components/ui/pill-button';
import { MaxContentWidth, Radius, Shadows, Spacing } from '@/constants/theme';
import { useResolvedScheme, useTheme } from '@/hooks/use-theme';
import { api, asPlaceResult, providerPhotoUrl, providerSuggestionAsCatalogPlace } from '@/lib/api';
import { useAuthStore } from '@/lib/auth-store';
import { hapticFeedback } from '@/lib/haptics';
import { useHeroStore } from '@/lib/hero-transition';
import { queryKeys } from '@/lib/query-keys';
import { useToastStore } from '@/lib/toast-store';
import type { CatalogPhoto, CatalogPlace, PlaceReview, ProviderPlaceReference } from '@/lib/types';
import { isUuid } from '@/lib/uuid';

type TabKey = 'overview' | 'reviews' | 'photos' | 'nearby';

type GalleryPhoto = {
  uri: string;
  attribution?: string;
  sourceUrl?: string;
  licenseId?: string;
  licenseUrl?: string;
};

const HERO_HEIGHT = 312;

/** Google `PRICE_LEVEL_*` enums → the rupee glyphs the detail sheet shows. */
const PRICE_LEVEL_LABELS: Record<string, string> = {
  PRICE_LEVEL_INEXPENSIVE: '₹',
  PRICE_LEVEL_MODERATE: '₹₹',
  PRICE_LEVEL_EXPENSIVE: '₹₹₹',
  PRICE_LEVEL_VERY_EXPENSIVE: '₹₹₹₹',
};

function formatCount(value: number): string {
  if (value < 1000) return String(value);
  const thousands = value / 1000;
  return `${thousands >= 10 ? Math.round(thousands) : Math.round(thousands * 10) / 10}K`;
}

function isOpenAllDay(hours?: string | null): boolean {
  return Boolean(hours && /\b24\s*\/\s*7\b|open 24/i.test(hours));
}

export function PlaceDetailScreen({
  id,
  date,
  provider,
}: {
  id: string;
  date?: string;
  /**
   * Live provider reference (Google). When present the screen renders the same
   * layout with the full Google detail payload instead of a catalog row.
   */
  provider?: ProviderPlaceReference & { sessionId: string };
}) {
  const theme = useTheme();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { width } = useWindowDimensions();
  const viewerId = useAuthStore((state) => state.user?.id);
  const showToast = useToastStore((state) => state.showToast);

  const brand = theme.accent;
  const onBrand = theme.onAccent;
  const pageBackground = theme.background;
  const sheetColor = theme.surfaceCard;
  const chipBackground = theme.backgroundElement;
  const chipBorder = theme.borderSubtle;
  const heroWidth = Math.min(width, MaxContentWidth);

  const validPlaceId = Boolean(provider) || isUuid(id);
  const heroRef = useRef<View>(null);
  const setHeroDestination = useHeroStore((state) => state.setDestination);
  const returnHero = useHeroStore((state) => state.returnHero);

  const [pickerOpen, setPickerOpen] = useState(false);
  const [shareChatOpen, setShareChatOpen] = useState(false);
  const [tab, setTab] = useState<TabKey>('overview');
  const [slideIndex, setSlideIndex] = useState(0);
  const [nearbyCategory, setNearbyCategory] = useState<string | null>(null);
  const [linkFailed, setLinkFailed] = useState(false);

  const place = useQuery({
    queryKey: provider
      ? ([
          'catalog',
          'provider-detail',
          provider.provider,
          provider.providerId,
          provider.sessionId,
        ] as const)
      : (['catalog', 'place', id] as const),
    queryFn: ({ signal }) =>
      provider
        ? api
            .getProviderPlaceDetails(provider, provider.sessionId, signal)
            .then((suggestion) =>
              providerSuggestionAsCatalogPlace(suggestion, provider.sessionId),
            )
        : api.getCatalogPlace(id, signal),
    enabled: validPlaceId,
    // Provider payloads are transient, no-store responses: never reuse them.
    ...(provider ? { staleTime: 0, gcTime: 0 } : {}),
  });
  const photos = useQuery({
    queryKey: ['catalog', 'photos', id],
    queryFn: ({ signal }) => api.getCatalogPhotos(id, signal),
    // Provider places carry their own gallery and have no catalog rows.
    enabled: validPlaceId && !provider,
  });
  const item = place.data;

  const savedIds = useQuery({
    queryKey: queryKeys.savedPlaceIds(),
    queryFn: ({ signal }) => api.getSavedPlaceIds(signal),
    // Saving needs a catalog row; provider places are kept via a board instead.
    enabled: Boolean(viewerId && validPlaceId && !provider),
  });
  const saved = provider ? false : (savedIds.data?.placeIds.includes(id) ?? false);
  const toggleSaved = useMutation({
    mutationFn: () => (saved ? api.removeSavedPlace(id) : api.savePlace(id)),
    onSuccess: () => {
      hapticFeedback('success');
      void queryClient.invalidateQueries({ queryKey: queryKeys.savedPlaceIds() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.savedPlaces() });
    },
    onError: (error) => {
      showToast(
        error instanceof Error ? error.message : 'Couldn’t update saved places. Try again.',
        'error',
      );
    },
  });

  const publicBoardsQuery = useQuery({
    queryKey: ['catalog', 'place-boards', provider ? provider.providerId : id] as const,
    queryFn: ({ signal }) =>
      api.getPlacePublicBoards(provider ? provider.providerId : id, signal),
    enabled: validPlaceId,
    staleTime: 60_000,
  });
  const publicBoards = publicBoardsQuery.data?.items ?? [];

  const reviews = useQuery({
    queryKey: ['catalog', id, 'reviews', viewerId] as const,
    queryFn: ({ signal }) => api.getPlaceReviews(id, signal),
    // First-party reviews only exist for catalog rows; providers ship their own.
    enabled: Boolean(item && validPlaceId && !provider),
  });

  const hasCoordinates =
    Boolean(item) &&
    item?.coordinatesAvailable !== false &&
    Number.isFinite(item?.latitude) &&
    Number.isFinite(item?.longitude);

  const nearby = useQuery({
    queryKey: ['catalog', id, 'nearby', item?.latitude, item?.longitude] as const,
    queryFn: ({ signal }) =>
      api.getCatalogPlaces(
        {
          lat: item!.latitude,
          lng: item!.longitude,
          radius: 12_000,
          limit: 20,
        },
        signal,
      ),
    enabled: validPlaceId && hasCoordinates,
    staleTime: 5 * 60_000,
  });

  const nearbyPlaces = useMemo(
    () => (nearby.data?.items ?? []).filter((place) => place.id !== id).slice(0, 12),
    [nearby.data?.items, id],
  );

  const nearbyCategories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const place of nearbyPlaces) {
      counts.set(place.category.name, (counts.get(place.category.name) ?? 0) + 1);
    }
    return [...counts.entries()].sort(
      (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
    );
  }, [nearbyPlaces]);

  const filteredNearby = useMemo(
    () =>
      nearbyCategory
        ? nearbyPlaces.filter((place) => place.category.name === nearbyCategory)
        : nearbyPlaces,
    [nearbyCategory, nearbyPlaces],
  );

  const gallery = useMemo<GalleryPhoto[]>(() => {
    if (provider) {
      const credit =
        item?.photoAttribution ?? item?.imageAttribution ?? undefined;
      const names = item?.photoNames ?? [];
      const uris = names.map((name) => providerPhotoUrl(name, 1200));
      if (uris.length === 0 && item?.primaryImageUrl) {
        uris.push(item.primaryImageUrl);
      }
      return [...new Set(uris)].map((uri) => ({
        uri,
        ...(credit ? { attribution: credit } : {}),
      }));
    }
    const fromCatalog: GalleryPhoto[] = (photos.data ?? []).map((photo: CatalogPhoto) => ({
      uri: photo.publicUrl,
      attribution: photo.attribution,
      sourceUrl: photo.sourceUrl,
      licenseId: photo.licenseId,
      licenseUrl: photo.licenseUrl,
    }));
    const seen = new Set<string>();
    const combined: GalleryPhoto[] = [];
    for (const photo of fromCatalog) {
      if (seen.has(photo.uri)) continue;
      seen.add(photo.uri);
      combined.push(photo);
    }
    if (item?.primaryImageUrl && !seen.has(item.primaryImageUrl)) {
      combined.unshift({ uri: item.primaryImageUrl });
    }
    return combined;
  }, [item, photos.data, provider]);

  const heroSources = gallery.length > 0 ? gallery.map((photo) => photo.uri) : [];
  const primaryPhoto = photos.data?.find((photo) => photo.primary);
  /** Credit line for provider galleries: Google photographers, else Wikipedia. */
  const providerCredit = provider
    ? (item?.photoAttribution ?? item?.imageAttribution ?? null)
    : null;
  const providerSourceUrl = provider ? (item?.imageSourceUrl ?? null) : null;

  const measureHero = useCallback(() => {
    if (!item?.primaryImageUrl) return;
    heroRef.current?.measureInWindow((x, y, measuredWidth) => {
      if (measuredWidth > 0) {
        setHeroDestination(`place:${id}`, {
          x,
          y,
          width: measuredWidth,
          height: HERO_HEIGHT,
          borderRadius: 0,
        });
      }
    });
  }, [id, item?.primaryImageUrl, setHeroDestination]);

  useEffect(() => {
    if (!item?.primaryImageUrl) return;
    const timer = setTimeout(measureHero, 60);
    return () => clearTimeout(timer);
  }, [item?.primaryImageUrl, id, measureHero]);

  const leaveDetail = () => {
    const active = useHeroStore.getState().active;
    if (active?.entityId === `place:${id}` && returnHero(active.entityId)) {
      setTimeout(() => {
        if (router.canGoBack()) router.back();
        else router.replace('/(tabs)');
      }, 235);
      return;
    }
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)');
  };

  const openLink = async (url: string | null | undefined) => {
    setLinkFailed(false);
    if (!url) return;
    if (!/^https?:\/\//i.test(url) && !/^tel:/i.test(url)) {
      setLinkFailed(true);
      return;
    }
    try {
      await Linking.openURL(url);
    } catch {
      setLinkFailed(true);
    }
  };

  const savePlace = () => {
    if (!viewerId) {
      router.push('/(auth)/sign-in');
      return;
    }
    toggleSaved.mutate();
  };

  const sharePlace = async () => {
    if (!item) return;
    const mapUrl =
      item.navigationUrl ||
      (hasCoordinates
        ? `https://www.google.com/maps/search/?api=1&query=${item.latitude},${item.longitude}`
        : '');
    const address = item.formattedAddress ?? `${item.city.name}, ${item.region?.name ?? item.country?.name ?? ''}`;
    await Share.share({
      title: item.name,
      message: `${item.name}\n${address}${mapUrl ? `\n${mapUrl}` : ''}`,
      ...(Platform.OS === 'ios' && mapUrl ? { url: mapUrl } : {}),
    }).catch(() => undefined);
  };

  const handleSliderScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const measured = event.nativeEvent.layoutMeasurement.width;
    if (measured <= 0) return;
    const next = Math.max(
      0,
      Math.min(heroSources.length - 1, Math.round(event.nativeEvent.contentOffset.x / measured)),
    );
    setSlideIndex((current) => (current === next ? current : next));
  };

  const selectNearbyCategory = (category: string | null) => {
    setNearbyCategory(category);
    setTab('nearby');
  };

  if (!validPlaceId) {
    return (
      <View style={[styles.screen, { backgroundColor: pageBackground }]}>
        <ScreenHeader title="Place" onBack={leaveDetail} />
        <View style={styles.stateWrap}>
          <EmptySection icon="location-outline" title="This place link is invalid." />
        </View>
      </View>
    );
  }

  if (place.isPending) {
    return (
      <View style={[styles.screen, { backgroundColor: pageBackground }]}>
        <ScreenHeader title="Place" onBack={leaveDetail} />
        <View style={styles.stateWrap}>
          <LoadingSection for="place" />
        </View>
      </View>
    );
  }

  if (place.isError || !item) {
    return (
      <View style={[styles.screen, { backgroundColor: pageBackground }]}>
        <ScreenHeader title="Place" onBack={leaveDetail} />
        <View style={styles.stateWrap}>
          <EmptySection
            icon="location-outline"
            title="This place is unavailable."
            description={place.error instanceof Error ? place.error.message : undefined}
            action="Try again"
            onAction={() => void place.refetch()}
          />
        </View>
      </View>
    );
  }

  const hours = item.openingHours?.trim() || null;
  const openAllDay = isOpenAllDay(hours);
  const description = item.description?.trim() || item.shortDescription?.trim() || null;
  const address = item.formattedAddress?.trim() || `${item.city.name}, ${item.region?.name ?? item.country?.name ?? ''}`;
  const mapsSearchUrl = hasCoordinates
    ? `https://www.google.com/maps/search/?api=1&query=${item.latitude},${item.longitude}`
    : item.navigationUrl || null;
  const directionsUrl = item.navigationUrl || mapsSearchUrl;
  const reviewCount = provider ? (item.userRatingCount ?? 0) : (reviews.data?.count ?? 0);
  const reviewAverage = provider ? (item.rating ?? null) : (reviews.data?.average ?? null);
  const priceLabel = item.priceLevel ? PRICE_LEVEL_LABELS[item.priceLevel] ?? null : null;
  const ratingParts = [
    reviewCount > 0 && reviewAverage != null
      ? `${reviewAverage.toFixed(1)} ★ (${formatCount(reviewCount)})`
      : null,
    // Google supplies a human readable type ("Castle"); catalog rows keep their slug.
    item.primaryTypeDisplayName || item.category.name,
    priceLabel,
    item.city.name,
  ].filter(Boolean);
  const heroButtonStyle = [styles.heroButton, { borderColor: 'rgba(255,255,255,0.3)' }];
  const shareChatPlace = {
    id: provider ? provider.providerId : id,
    name: item.name,
    subtitle: item.formattedAddress ?? address,
    imageUrl: item.primaryImageUrl ?? null,
    link: mapsSearchUrl,
  };
  const backIcon = Platform.OS === 'android' ? 'arrow-back' : 'chevron-back';

  const tabs: { key: TabKey; label: string }[] = [
    { key: 'overview', label: 'Overview' },
    { key: 'reviews', label: 'Reviews' },
    { key: 'photos', label: 'Photos' },
    { key: 'nearby', label: 'Nearby' },
  ];

  const nearbyChips = (nearbyCategories.length > 0
    ? nearbyCategories
    : item.tags?.slice(0, 4).map((tag) => [tag, 0] as [string, number]) ?? []
  ).slice(0, 6);

  return (
    <View style={[styles.screen, { backgroundColor: pageBackground }]}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        stickyHeaderIndices={[]}
      >
        <View style={[styles.column, { width: heroWidth }]}>
          {/* Hero photo slider */}
          <View
            ref={heroRef}
            onLayout={measureHero}
            style={[styles.hero, { width: heroWidth, height: HERO_HEIGHT }]}
          >
            {heroSources.length > 0 ? (
              <ScrollView
                horizontal
                pagingEnabled
                showsHorizontalScrollIndicator={false}
                decelerationRate="fast"
                snapToInterval={heroWidth}
                snapToAlignment="start"
                scrollEventThrottle={16}
                onScroll={handleSliderScroll}
                onMomentumScrollEnd={handleSliderScroll}
              >
                {heroSources.map((uri, index) => (
                  <Image
                    key={`${uri}-${index}`}
                    source={{ uri }}
                    style={{ width: heroWidth, height: HERO_HEIGHT }}
                    contentFit="cover"
                    transition={160}
                    recyclingKey={uri}
                  />
                ))}
              </ScrollView>
            ) : (
              <View style={[styles.heroPlaceholder, { backgroundColor: theme.backgroundElement }]}>
                <Ionicons name="image-outline" size={44} color={theme.textSecondary} />
                <ThemedText type="small" themeColor="textSecondary">
                  No photo available
                </ThemedText>
              </View>
            )}

            <View pointerEvents="none" style={styles.heroTopShade}>
              <Svg width="100%" height="100%">
                <Defs>
                  <LinearGradient id="place-hero-top-shade" x1="0" y1="0" x2="0" y2="1">
                    <Stop offset="0" stopColor="#000000" stopOpacity="0.55" />
                    <Stop offset="0.5" stopColor="#000000" stopOpacity="0.2" />
                    <Stop offset="1" stopColor="#000000" stopOpacity="0" />
                  </LinearGradient>
                </Defs>
                <Rect width="100%" height="100%" fill="url(#place-hero-top-shade)" />
              </Svg>
            </View>

            <View style={styles.heroControls}>
              <IconButton
                icon={backIcon}
                label="Go back"
                onPress={leaveDetail}
                size={42}
                color="#FFFFFF"
                backgroundColor="rgba(17, 17, 17, 0.42)"
                style={heroButtonStyle}
              />
              <View style={styles.heroControlsRight}>
                <IconButton
                  icon="share-social-outline"
                  label={`Share ${item.name}`}
                  onPress={() => void sharePlace()}
                  size={42}
                  color="#FFFFFF"
                  backgroundColor="rgba(17, 17, 17, 0.42)"
                  style={heroButtonStyle}
                />
                {provider ? null : (
                  <IconButton
                    icon={saved ? 'bookmark' : 'bookmark-outline'}
                    label={saved ? 'Remove saved place' : 'Save place'}
                    onPress={savePlace}
                    size={42}
                    color="#FFFFFF"
                    backgroundColor="rgba(17, 17, 17, 0.42)"
                    style={heroButtonStyle}
                  />
                )}
              </View>
            </View>

            {heroSources.length > 0 ? (
              <View style={styles.photoCount} pointerEvents="none">
                <ThemedText style={styles.photoCountText}>
                  {Math.min(slideIndex + 1, heroSources.length)}/{heroSources.length}
                </ThemedText>
              </View>
            ) : null}
          </View>

          {/* Overlapping detail sheet */}
          <View
            style={[
              styles.sheet,
              { backgroundColor: sheetColor, marginTop: -24 },
            ]}
          >
            <View style={styles.titleBlock}>
              <View style={styles.titleRow}>
                <ThemedText style={[styles.title, styles.titleFlex]} accessibilityRole="header">
                  {item.name}
                </ThemedText>
                <IconButton
                  icon="paper-plane-outline"
                  label="Share to chat"
                  onPress={() => setShareChatOpen(true)}
                  backgroundColor={theme.backgroundElement}
                />
              </View>
              <ThemedText type="smallBold" themeColor="textSecondary" style={styles.metaLine}>
                {ratingParts.join(' · ')}
              </ThemedText>
              <View style={styles.addressRow}>
                <Ionicons name="location-outline" size={14} color={theme.textSecondary} />
                <ThemedText type="small" themeColor="textSecondary" numberOfLines={2} style={styles.addressText}>
                  {address}
                </ThemedText>
              </View>
            </View>

            {/* Quick actions */}
            <View style={styles.quickActions}>
              <PillButton
                label="Directions"
                onPress={() => void openLink(directionsUrl)}
                backgroundColor={brand}
                textColor={onBrand}
                leadingIcon={<Ionicons name="navigate" size={18} color={onBrand} />}
                style={[styles.directionsButton, Shadows.fab]}
              />
              {provider ? null : (
                <QuickAction
                  icon={saved ? 'bookmark' : 'bookmark-outline'}
                  label={saved ? 'Saved' : 'Save'}
                  active={saved}
                  onPress={savePlace}
                  loading={toggleSaved.isPending}
                />
              )}
              <QuickAction
                icon="share-social-outline"
                label="Share"
                onPress={() => void sharePlace()}
              />
              <QuickAction
                icon="add-circle-outline"
                label="Add to Board"
                onPress={() => setPickerOpen(true)}
              />
            </View>

            {toggleSaved.isError ? (
              <ThemedText accessibilityRole="alert" themeColor="danger" style={styles.inlineError}>
                Couldn’t update saved places. Try again.
              </ThemedText>
            ) : null}

            {/* Tabs */}
            <View style={[styles.tabRow, { borderBottomColor: theme.borderSubtle }]}>
              {tabs.map((entry) => {
                const active = entry.key === tab;
                return (
                  <Pressable
                    key={entry.key}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: active }}
                    accessibilityLabel={entry.label}
                    onPress={() => setTab(entry.key)}
                    style={styles.tabButton}
                  >
                    <ThemedText
                      type="smallBold"
                      style={{ color: active ? brand : theme.textSecondary }}
                    >
                      {entry.label}
                    </ThemedText>
                    <View
                      style={[
                        styles.tabUnderline,
                        { backgroundColor: active ? brand : 'transparent' },
                      ]}
                    />
                  </Pressable>
                );
              })}
            </View>

            {/* Tab content */}
            {tab === 'overview' ? (
              <View style={styles.tabContent}>
                <View style={styles.infoList}>
                  <InfoRow
                    icon="time-outline"
                    label={hours ?? 'Opening hours unavailable'}
                    tone={openAllDay ? 'open' : undefined}
                  />
                  {item.phone ? (
                    <InfoRow
                      icon="call-outline"
                      label={item.phone}
                      onPress={() => void openLink(`tel:${item.phone?.replace(/[^\d+()]/g, '')}`)}
                      rightIcon="open-outline"
                    />
                  ) : null}
                  {item.websiteUri ? (
                    <InfoRow
                      icon="globe-outline"
                      label="Website"
                      onPress={() => void openLink(item.websiteUri)}
                      rightIcon="open-outline"
                    />
                  ) : null}
                  <InfoRow
                    icon="navigate-outline"
                    label="View on Google Maps"
                    onPress={() => void openLink(mapsSearchUrl)}
                    rightIcon="open-outline"
                  />
                </View>

                <SectionDivider color={theme.borderSubtle} />

                <View style={styles.sectionBlock}>
                  <ThemedText style={styles.sectionTitle}>About</ThemedText>
                  <ThemedText themeColor="textSecondary" style={styles.aboutText}>
                    {description ?? 'No description is available for this place yet.'}
                  </ThemedText>
                </View>

                <SectionDivider color={theme.borderSubtle} />

                <View style={styles.sectionBlock}>
                  <View style={styles.sectionHeadingRow}>
                    <ThemedText style={styles.sectionTitle}>Nearby</ThemedText>
                    {nearbyPlaces.length > 0 ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="See all nearby places"
                        onPress={() => setTab('nearby')}
                      >
                        <ThemedText type="smallBold" style={{ color: brand }}>
                          See all
                        </ThemedText>
                      </Pressable>
                    ) : null}
                  </View>
                  {nearby.isPending ? (
                    <ThemedText type="small" themeColor="textSecondary">
                      Looking for places nearby…
                    </ThemedText>
                  ) : nearbyChips.length > 0 ? (
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.chipRow}
                    >
                      {nearbyChips.map(([category, count]) => (
                        <NearbyChip
                          key={category}
                          label={category}
                          count={count}
                          selected={nearbyCategory === category}
                          onPress={() => selectNearbyCategory(category)}
                        />
                      ))}
                    </ScrollView>
                  ) : (
                    <ThemedText type="small" themeColor="textSecondary">
                      No nearby places found yet.
                    </ThemedText>
                  )}
                </View>

                {publicBoards.length > 0 ? (
                  <>
                    <SectionDivider color={theme.borderSubtle} />
                    <View style={styles.sectionBlock}>
                      <ThemedText style={styles.sectionTitle}>Used in public boards</ThemedText>
                      <View style={styles.boardList}>
                        {publicBoards.slice(0, 4).map((board) => (
                          <Pressable
                            key={board.id}
                            accessibilityRole="button"
                            accessibilityLabel={`Open board ${board.title}`}
                            onPress={() => router.push(`/board/${board.id}`)}
                            style={({ pressed }) => [
                              styles.boardRow,
                              { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle },
                              pressed && styles.pressed,
                            ]}
                          >
                            <View style={[styles.boardCover, { backgroundColor: theme.backgroundElement }]}>
                              {board.coverImageUrl ? (
                                <Image
                                  source={{ uri: board.coverImageUrl }}
                                  style={StyleSheet.absoluteFill}
                                  contentFit="cover"
                                  transition={120}
                                  recyclingKey={board.id}
                                />
                              ) : (
                                <Ionicons name="map-outline" size={18} color={theme.textSecondary} />
                              )}
                            </View>
                            <View style={styles.boardCopy}>
                              <ThemedText type="smallBold" numberOfLines={1}>
                                {board.title}
                              </ThemedText>
                              <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                                {board.owner.name}
                                {board.destination ? ` · ${board.destination}` : ''}
                              </ThemedText>
                            </View>
                            <Ionicons name="chevron-forward" size={16} color={theme.textSecondary} />
                          </Pressable>
                        ))}
                      </View>
                    </View>
                  </>
                ) : null}

                <SectionDivider color={theme.borderSubtle} />

                {provider ? null : (
                  <>
                    <PlaceWeather id={id} initialDate={date} />
                    <SectionDivider color={theme.borderSubtle} />
                  </>
                )}

                {provider && providerCredit ? (
                  <View style={styles.creditRow}>
                    <ThemedText type="small" themeColor="textSecondary">
                      Photo: {providerCredit}
                    </ThemedText>
                    {providerSourceUrl ? (
                      <View style={styles.creditLinks}>
                        <PillButton
                          compact
                          variant="ghost"
                          label="Source"
                          onPress={() => void openLink(providerSourceUrl)}
                        />
                      </View>
                    ) : null}
                  </View>
                ) : null}

                {primaryPhoto ? (
                  <View style={styles.creditRow}>
                    <ThemedText type="small" themeColor="textSecondary">
                      Photo: {primaryPhoto.attribution}
                    </ThemedText>
                    <View style={styles.creditLinks}>
                      <PillButton
                        compact
                        variant="ghost"
                        label="Source"
                        onPress={() => void openLink(primaryPhoto.sourceUrl)}
                      />
                      <PillButton
                        compact
                        variant="ghost"
                        label={primaryPhoto.licenseId}
                        onPress={() => void openLink(primaryPhoto.licenseUrl)}
                      />
                    </View>
                  </View>
                ) : null}

                {photos.isError ? (
                  <PillButton
                    compact
                    variant="ghost"
                    label="Retry photo credits"
                    onPress={() => void photos.refetch()}
                  />
                ) : null}
                {linkFailed ? (
                  <ThemedText accessibilityRole="alert" themeColor="danger" style={styles.inlineError}>
                    Couldn’t open the link.
                  </ThemedText>
                ) : null}
              </View>
            ) : null}

            {tab === 'reviews' ? (
              <View style={styles.tabContent}>
                {provider ? (
                  <ProviderReviews
                    reviews={item.reviews ?? []}
                    rating={reviewAverage}
                    count={reviewCount}
                  />
                ) : (
                  <PlaceReviews id={id} />
                )}
              </View>
            ) : null}

            {tab === 'photos' ? (
              <View style={styles.tabContent}>
                {gallery.length > 0 ? (
                  <>
                    <View style={styles.photoGrid}>
                      {gallery.map((photo, index) => (
                        <View
                          key={`${photo.uri}-${index}`}
                          style={[styles.photoTile, { backgroundColor: theme.backgroundElement }]}
                        >
                          <Image
                            source={{ uri: photo.uri }}
                            style={StyleSheet.absoluteFill}
                            contentFit="cover"
                            transition={140}
                            recyclingKey={photo.uri}
                          />
                        </View>
                      ))}
                    </View>
                    {provider ? (
                      providerCredit ? (
                        <View style={styles.creditRow}>
                          <ThemedText type="small" themeColor="textSecondary">
                            {providerCredit}
                          </ThemedText>
                          {providerSourceUrl ? (
                            <View style={styles.creditLinks}>
                              <PillButton
                                compact
                                variant="ghost"
                                label="Source"
                                onPress={() => void openLink(providerSourceUrl)}
                              />
                            </View>
                          ) : null}
                        </View>
                      ) : null
                    ) : primaryPhoto ? (
                      <View style={styles.creditRow}>
                        <ThemedText type="small" themeColor="textSecondary">
                          {primaryPhoto.attribution}
                        </ThemedText>
                        <View style={styles.creditLinks}>
                          <PillButton
                            compact
                            variant="ghost"
                            label="Photo source"
                            onPress={() => void openLink(primaryPhoto.sourceUrl)}
                          />
                          <PillButton
                            compact
                            variant="ghost"
                            label={primaryPhoto.licenseId}
                            onPress={() => void openLink(primaryPhoto.licenseUrl)}
                          />
                        </View>
                      </View>
                    ) : null}
                  </>
                ) : (
                  <EmptySection icon="images-outline" title="No photos yet" description="Photos for this place will appear here." />
                )}
              </View>
            ) : null}

            {tab === 'nearby' ? (
              <View style={styles.tabContent}>
                {nearbyCategories.length > 0 ? (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.chipRow}
                  >
                    <NearbyChip
                      label="All"
                      selected={nearbyCategory === null}
                      onPress={() => setNearbyCategory(null)}
                    />
                    {nearbyCategories.map(([category, count]) => (
                      <NearbyChip
                        key={category}
                        label={category}
                        count={count}
                        selected={nearbyCategory === category}
                        onPress={() => setNearbyCategory(category)}
                      />
                    ))}
                  </ScrollView>
                ) : null}
                {nearby.isPending ? (
                  <LoadingSection for="places" compact />
                ) : nearby.isError ? (
                  <PillButton
                    compact
                    variant="ghost"
                    label="Retry nearby places"
                    onPress={() => void nearby.refetch()}
                  />
                ) : filteredNearby.length > 0 ? (
                  <View style={styles.nearbyList}>
                    {filteredNearby.map((place: CatalogPlace) => (
                      <NearbyPlaceRow
                        key={place.id}
                        place={place}
                        onPress={() =>
                          router.push({ pathname: '/catalog', params: { place: place.id } })
                        }
                      />
                    ))}
                  </View>
                ) : (
                  <ThemedText type="small" themeColor="textSecondary">
                    No nearby places found in this category.
                  </ThemedText>
                )}
              </View>
            ) : null}

            {/* Footer info */}
            <View style={[styles.footerNote, { backgroundColor: chipBackground, borderColor: chipBorder }]}>
              <View style={[styles.footerIcon, { backgroundColor: brand }]}>
                <Ionicons name="information" size={16} color={onBrand} />
              </View>
              <View style={styles.footerCopy}>
                <ThemedText type="smallBold">Place Details</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {provider
                    ? 'Address, hours, contact details, photos, Google reviews and nearby places.'
                    : 'Address, hours, map link, photos, traveler reviews and nearby places.'}
                </ThemedText>
              </View>
            </View>
          </View>
        </View>
      </ScrollView>

      <AddToBoardModal
        visible={pickerOpen}
        place={asPlaceResult(item)}
        onClose={() => setPickerOpen(false)}
      />
      {shareChatOpen ? (
        <ShareToChatSheet
          place={shareChatPlace}
          onClose={() => setShareChatOpen(false)}
        />
      ) : null}
    </View>
  );
}

function QuickAction({
  icon,
  label,
  onPress,
  active = false,
  loading = false,
}: {
  icon: ComponentProps<typeof Ionicons>['name'];
  label: string;
  onPress: () => void;
  active?: boolean;
  loading?: boolean;
}) {
  const theme = useTheme();
  const brand = theme.accent;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ busy: loading }}
      disabled={loading}
      onPress={onPress}
      style={({ pressed }) => [styles.quickAction, pressed && styles.pressed]}
    >
      <View
        style={[
          styles.quickActionIcon,
          {
            backgroundColor: active ? brand : theme.backgroundElement,
            borderColor: active ? brand : theme.borderSubtle,
          },
        ]}
      >
        <Ionicons
          name={icon}
          size={20}
          color={active ? theme.onAccent : theme.text}
        />
      </View>
      <ThemedText
        type="smallBold"
        numberOfLines={2}
        style={[styles.quickActionLabel, { color: active ? brand : theme.textSecondary }]}
      >
        {loading ? '…' : label}
      </ThemedText>
    </Pressable>
  );
}

function InfoRow({
  icon,
  label,
  tone,
  onPress,
  rightIcon,
}: {
  icon: ComponentProps<typeof Ionicons>['name'];
  label: string;
  tone?: 'open';
  onPress?: () => void;
  rightIcon?: React.ComponentProps<typeof Ionicons>['name'];
}) {
  const theme = useTheme();
  const dark = useResolvedScheme() === 'dark';
  const openColor = dark ? '#8BD5AE' : '#237A4B';
  const content = (
    <>
      <Ionicons name={icon} size={19} color={theme.textSecondary} />
      <ThemedText
        style={[styles.infoLabel, tone === 'open' ? { color: openColor, fontWeight: '700' } : null]}
        numberOfLines={2}
      >
        {label}
      </ThemedText>
      {rightIcon ? (
        <Ionicons name={rightIcon} size={17} color={theme.textSecondary} />
      ) : null}
    </>
  );
  if (!onPress) return <View style={styles.infoRow}>{content}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.infoRow, pressed && styles.pressed]}
    >
      {content}
    </Pressable>
  );
}

function StarRow({ rating }: { rating: number }) {
  const rounded = Math.round(rating);
  return (
    <View style={styles.reviewStars} accessibilityLabel={`${rounded} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((step) => (
        <Ionicons
          key={step}
          name={step <= rounded ? 'star' : 'star-outline'}
          size={13}
          color="#F5A623"
        />
      ))}
    </View>
  );
}

/** Google review snippets for provider places; the catalog path uses PlaceReviews. */
function ProviderReviews({
  reviews,
  rating,
  count,
}: {
  reviews: PlaceReview[];
  rating: number | null;
  count: number;
}) {
  const theme = useTheme();
  if (reviews.length === 0) {
    return (
      <EmptySection
        icon="star-outline"
        title={count > 0 ? 'Google reviews are unavailable' : 'No reviews yet'}
        description={
          count > 0
            ? `This place has ${formatCount(count)} Google ratings.`
            : 'Be the first to share what you found here.'
        }
      />
    );
  }
  return (
    <View style={styles.reviewList}>
      <View style={styles.reviewSummary}>
        <ThemedText style={styles.reviewScore}>
          {rating != null ? rating.toFixed(1) : '—'}
        </ThemedText>
        <View style={styles.reviewSummaryCopy}>
          {rating != null ? <StarRow rating={rating} /> : null}
          <ThemedText type="small" themeColor="textSecondary">
            {count > 0 ? `${formatCount(count)} Google ratings` : 'Google ratings'}
          </ThemedText>
        </View>
      </View>

      {reviews.map((review, index) => (
        <View
          key={`${review.publishedAt ?? 'review'}-${index}`}
          style={[styles.reviewCard, { backgroundColor: theme.backgroundElement, borderColor: theme.borderSubtle }]}
        >
          <View style={styles.reviewHead}>
            <ThemedText type="smallBold" numberOfLines={1} style={styles.reviewAuthor}>
              {review.author ?? 'Google user'}
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {review.relativeTime ?? ''}
            </ThemedText>
          </View>
          {review.rating != null ? <StarRow rating={review.rating} /> : null}
          <ThemedText type="small" themeColor="textSecondary" style={styles.reviewText}>
            {review.text}
          </ThemedText>
        </View>
      ))}

      <ThemedText type="small" themeColor="textSecondary">
        Reviews shown as provided by Google.
      </ThemedText>
    </View>
  );
}

function NearbyChip({
  label,
  count,
  selected,
  onPress,
}: {
  label: string;
  count?: number;
  selected: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const brand = theme.accent;
  const background = theme.backgroundElement;
  const border = theme.borderSubtle;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={count ? `${label}, ${count} places` : label}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.nearbyChip,
        {
          backgroundColor: selected ? brand : background,
          borderColor: selected ? brand : border,
        },
        pressed && styles.pressed,
      ]}
    >
      <Ionicons
        name="location-sharp"
        size={14}
        color={selected ? theme.onAccent : brand}
      />
      <ThemedText
        type="smallBold"
        style={{ color: selected ? theme.onAccent : theme.text }}
      >
        {label}
        {count ? ` · ${count}` : ''}
      </ThemedText>
    </Pressable>
  );
}

function NearbyPlaceRow({ place, onPress }: { place: CatalogPlace; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Open ${place.name}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.nearbyRow,
        { borderColor: theme.borderSubtle, backgroundColor: theme.surfaceCard },
        pressed && styles.pressed,
      ]}
    >
      <View style={[styles.nearbyImage, { backgroundColor: theme.backgroundElement }]}>
        {place.primaryImageUrl ? (
          <Image
            source={{ uri: place.primaryImageUrl }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            transition={120}
          />
        ) : (
          <Ionicons name="location-outline" size={20} color={theme.textSecondary} />
        )}
      </View>
      <View style={styles.nearbyCopy}>
        <ThemedText type="smallBold" numberOfLines={1}>
          {place.name}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
          {place.category.name} · {place.city.name}
        </ThemedText>
      </View>
      <Ionicons name="chevron-forward" size={17} color={theme.textSecondary} />
    </Pressable>
  );
}

function SectionDivider({ color }: { color: string }) {
  return <View style={[styles.divider, { backgroundColor: color }]} />;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  stateWrap: { flex: 1, padding: Spacing.four, justifyContent: 'center' },
  scrollContent: { alignItems: 'center', paddingBottom: Spacing.six + Spacing.four },
  column: { alignSelf: 'center' },
  hero: {
    overflow: 'hidden',
    backgroundColor: '#1A1A1A',
  },
  heroPlaceholder: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.two },
  heroTopShade: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 128,
  },
  heroControls: {
    position: 'absolute',
    top: Spacing.three,
    left: Spacing.four,
    right: Spacing.four,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  heroControlsRight: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  heroButton: { borderWidth: StyleSheet.hairlineWidth },
  photoCount: {
    position: 'absolute',
    right: Spacing.four,
    bottom: 40,
    minWidth: 46,
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radius.full,
    backgroundColor: 'rgba(17, 17, 17, 0.62)',
  },
  photoCountText: { color: '#FFFFFF', fontSize: 12, lineHeight: 16, fontWeight: '700' },
  sheet: {
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.four,
    paddingBottom: Spacing.five,
    gap: Spacing.three,
  },
  titleBlock: { gap: 6 },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.two },
  titleFlex: { flex: 1 },
  title: {
    fontSize: 26,
    lineHeight: 32,
    fontWeight: '800',
    letterSpacing: -0.6,
  },
  boardList: { gap: Spacing.two },
  boardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderWidth: 1,
    borderRadius: Radius.lg,
    padding: Spacing.two,
  },
  boardCover: {
    width: 46,
    height: 46,
    borderRadius: Radius.md,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  boardCopy: { flex: 1, minWidth: 0, gap: 1 },
  metaLine: { fontSize: 13, lineHeight: 18 },
  addressRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 5 },
  addressText: { flex: 1, lineHeight: 18 },
  quickActions: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.two,
  },
  directionsButton: {
    flex: 1,
    minHeight: 46,
    paddingHorizontal: Spacing.three,
    marginTop: 3,
  },
  quickAction: {
    width: 64,
    alignItems: 'center',
    gap: 5,
  },
  quickActionIcon: {
    width: 44,
    height: 44,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
  },
  quickActionLabel: {
    fontSize: 11,
    lineHeight: 13,
    textAlign: 'center',
    fontWeight: '700',
  },
  inlineError: { fontSize: 12, lineHeight: 16 },
  tabRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
    marginTop: 2,
  },
  tabButton: {
    flex: 1,
    alignItems: 'center',
    paddingTop: 4,
    gap: 8,
  },
  tabUnderline: {
    height: 3,
    width: 34,
    borderRadius: Radius.full,
  },
  tabContent: { gap: Spacing.three, paddingTop: Spacing.one },
  infoList: { gap: Spacing.two },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    minHeight: 36,
    paddingVertical: 2,
  },
  infoLabel: { flex: 1, fontSize: 14, lineHeight: 20, fontWeight: '600' },
  divider: { height: StyleSheet.hairlineWidth, width: '100%' },
  sectionBlock: { gap: Spacing.two },
  sectionHeadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  sectionTitle: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  aboutText: { fontSize: 14, lineHeight: 21 },
  chipRow: { gap: Spacing.two, paddingVertical: 2, paddingRight: Spacing.two },
  nearbyChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 36,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.full,
    borderWidth: StyleSheet.hairlineWidth,
  },
  nearbyList: { gap: Spacing.two },
  nearbyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    padding: 8,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
  },
  nearbyImage: {
    width: 56,
    height: 56,
    borderRadius: 14,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  nearbyCopy: { flex: 1, minWidth: 0, gap: 2 },
  creditRow: { gap: Spacing.two },
  creditLinks: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  reviewList: { gap: Spacing.three },
  reviewSummary: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  reviewScore: { fontSize: 40, lineHeight: 44, fontWeight: '700' },
  reviewSummaryCopy: { gap: 4 },
  reviewCard: {
    gap: Spacing.two,
    padding: Spacing.three,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
  },
  reviewHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  reviewAuthor: { flex: 1 },
  reviewStars: { flexDirection: 'row', gap: 2 },
  reviewText: { fontSize: 13, lineHeight: 19 },
  photoGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  photoTile: {
    width: '48%',
    aspectRatio: 1,
    borderRadius: 18,
    overflow: 'hidden',
  },
  footerNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.three,
    padding: Spacing.three,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    marginTop: Spacing.one,
  },
  footerIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footerCopy: { flex: 1, gap: 2 },
  pressed: { opacity: 0.78 },
});
