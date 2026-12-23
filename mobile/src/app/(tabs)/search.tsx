import { LoadingSection } from '@/components/ui/loading-section';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withTiming, ZoomIn } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BRAND_COLORS, type DiscoveryBanner } from '@travel-board/shared';
import type { CatalogPlace } from '@/lib/types';

import { Avatar } from '@/components/avatar';
import { DiscoverySearchField } from '@/components/discovery/discovery-search-field';
import { PlacePhotoCard } from '@/components/discovery/place-photo-card';
import { ScaleCarousel } from '@/shared/components/molecules/scale-carousel';
import { ThemedText } from '@/components/themed-text';
import { Ionicons } from '@/components/ui/brand-icons';
import { PillButton } from '@/components/ui/pill-button';
import { BottomTabInset, Shadows, Spacing } from '@/constants/theme';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { useTheme } from '@/hooks/use-theme';
import { api, placeCredit } from '@/lib/api';
import { useDeviceLocationStore } from '@/lib/device-location';
import { queryKeys } from '@/lib/query-keys';

const bannerIcons: Record<DiscoveryBanner['icon'], keyof typeof Ionicons.glyphMap> = {
  winter: 'snow-outline', desert: 'sunny-outline', coast: 'water-outline', adventure: 'trail-sign-outline',
};

export default function SearchScreen() {
  const theme = useTheme();
  const router = useRouter();
  const [input, setInput] = useState('');
  const [query, setQuery] = useState('');
  const meQuery = useQuery({ queryKey: queryKeys.me(), queryFn: api.me });
  const me = meQuery.data?.user;
  const homeBase = me?.homeBase?.trim() ?? '';
  const storedLocation = useDeviceLocationStore((state) => state.location);
  const nearby: {
    latitude?: number;
    longitude?: number;
    radiusMeters?: number;
  } = storedLocation && !query && !homeBase
    ? {
        latitude: storedLocation.latitude,
        longitude: storedLocation.longitude,
        radiusMeters: 30_000,
      }
    : {};
  useEffect(() => {
    const timer = setTimeout(() => setQuery(input.trim().slice(0, 120)), 280);
    return () => clearTimeout(timer);
  }, [input]);

  const PAGE_SIZE = 20;
  const providerQuery = query || (homeBase
    ? `popular attractions in ${homeBase}`
    : storedLocation
      ? 'popular places near me'
      : 'popular places in India');
  const places = useInfiniteQuery({
    queryKey: query
      ? ['catalog', 'mobile-search', query]
      : ['catalog', 'inspiration', homeBase, storedLocation?.latitude ?? null, storedLocation?.longitude ?? null],
    enabled: Boolean(query) || meQuery.isSuccess || meQuery.isError,
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam, signal }) => {
      if (pageParam) {
        const page = await api.discoverCatalogPlaces(
          providerQuery,
          { maxResults: PAGE_SIZE, pageToken: pageParam, ...nearby },
          signal,
        );
        return { items: page.items, nextPageToken: page.nextPageToken };
      }
      const localRequest = query
        ? api.getCatalogPlaces({ q: query, limit: 24 }, signal)
        : api.getCatalogPlaces(
            {
              limit: 50,
              ...(nearby.latitude != null
                ? {
                    lat: nearby.latitude,
                    lng: nearby.longitude,
                    radius: nearby.radiusMeters,
                  }
                : {}),
            },
            signal,
          );
      const [local, provider] = await Promise.allSettled([
        localRequest,
        api.discoverCatalogPlaces(
          providerQuery,
          { maxResults: PAGE_SIZE, ...nearby },
          signal,
        ),
      ]);
      if (signal.aborted) throw new Error('aborted');
      if (local.status === 'rejected' && provider.status === 'rejected') throw local.reason;
      const localItems = local.status === 'fulfilled' ? local.value.items : [];
      const providerItems = provider.status === 'fulfilled' ? provider.value.items : [];
      const seen = new Set<string>();
      const items = [...localItems, ...providerItems].filter((item) => {
        if (seen.has(item.id)) return false;
        seen.add(item.id);
        return true;
      });
      return {
        items,
        nextPageToken: provider.status === 'fulfilled' ? provider.value.nextPageToken : null,
      };
    },
    getNextPageParam: (lastPage) => lastPage.nextPageToken ?? undefined,
    staleTime: 0,
    gcTime: 0,
  });
  const travelers = useQuery({
    queryKey: ['travelers', 'mobile-search', query],
    queryFn: () => api.searchUsers(query),
    enabled: Boolean(query),
  });
  const banners = useQuery({
    queryKey: ['explore', 'banners'],
    queryFn: ({ signal }) => api.getDiscoveryBanners(signal),
    staleTime: 30_000,
  });
  const catalog = places.data?.pages.flatMap((page) => page.items) ?? [];
  const cityPhotos = [...new Map(catalog.filter((item) => item.primaryImageUrl).reverse().map((item) => [item.city.slug, item])).values()];
  const featured = ['Jaipur', 'Jodhpur', 'Udaipur'];
  const cityOrder = (name: string) => {
    const index = featured.indexOf(name);
    return index < 0 ? featured.length : index;
  };
  cityPhotos.sort((left, right) => cityOrder(left.city.name) - cityOrder(right.city.name));
  const openPlace = (id: string) => router.push({ pathname: '/catalog', params: { place: id } });
  const openPlaceDetails = (item: CatalogPlace) => {
    if (item.providerReference) {
      router.push({
        pathname: '/catalog',
        params: { provider: JSON.stringify(item.providerReference) },
      });
      return;
    }
    openPlace(item.id);
  };
  const catalogFallback = places.isSuccess ? [
    { place: 'Rohtang Pass', title: 'Escape the Cold, Find Your Winter', description: 'Snowy trails, high mountain air and unforgettable escapes.', badge: 'Winter outings', icon: 'winter' as const },
    { place: 'Jaisalmer Fort', title: 'Chase the Golden Hour', description: 'Desert forts, old streets and slow evenings in Rajasthan.', badge: 'Desert escapes', icon: 'desert' as const },
    { place: 'Palolem Beach', title: 'Take the Scenic Way to the Sea', description: 'Quiet coves, coastal trails and unhurried beach days.', badge: 'Coastal days', icon: 'coast' as const },
  ].flatMap((entry, index) => {
    const place = catalog.find((candidate) => candidate.name.toLowerCase() === entry.place.toLowerCase());
    return place?.primaryImageUrl ? [{
      id: `catalog-fallback-${index}`,
      title: entry.title,
      description: entry.description,
      badge: entry.badge,
      icon: entry.icon,
      citySlug: place.city.slug,
      imageUrl: place.primaryImageUrl,
      position: index,
      active: true,
    }] : [];
  }) : [];
  const bannersForDisplay = banners.data?.length ? banners.data : catalogFallback;
  const interestKeywords: Record<string, string[]> = {
    CAFE_HIDDEN_GEMS: ['cafe', 'café', 'coffee', 'food', 'restaurant', 'bakery'],
    OUTDOOR_TRAILS: ['trail', 'trek', 'park', 'nature', 'hike', 'lake'],
    SCENIC_VIEWPOINTS: ['view', 'point', 'hill', 'sunset', 'lake', 'fort'],
    ART_DESIGN: ['art', 'museum', 'gallery', 'craft', 'design', 'palace'],
    ICONIC_LANDMARKS: ['fort', 'palace', 'monument', 'temple', 'landmark', 'tower', 'gate'],
    LOCAL_STREET_FOOD: ['food', 'market', 'street', 'restaurant', 'cafe', 'snack'],
  };
  const interestWords = (me?.onboardingInterests ?? []).flatMap(
    (interest) => interestKeywords[interest] ?? [],
  );
  const recommended = catalog
    .map((item, index) => {
      const haystack = `${item.name} ${item.category.name}`.toLowerCase();
      const score = interestWords.filter((word) => haystack.includes(word)).length;
      return { item, score, index };
    })
    .sort((left, right) => right.score - left.score || left.index - right.index)
    .map((entry) => entry.item)
    .slice(0, 12);

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top', 'left', 'right']}>
      <View style={styles.search}><DiscoverySearchField value={input} onChangeText={setInput} placeholder="Search place, outing spot or user" /></View>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={200}
        onScroll={({ nativeEvent }) => {
          const { layoutMeasurement, contentOffset, contentSize } = nativeEvent;
          if (layoutMeasurement.height + contentOffset.y >= contentSize.height - 320 && places.hasNextPage && !places.isFetchingNextPage) {
            void places.fetchNextPage();
          }
        }}
        refreshControl={<RefreshControl refreshing={places.isRefetching || banners.isRefetching} onRefresh={() => {
          void places.refetch();
          void banners.refetch();
          if (query) void travelers.refetch();
        }} />}
      >
        {!input.trim() ? (
          <>
            {bannersForDisplay.length ? <BannerCarousel key={bannersForDisplay.map((banner) => banner.id).join(':')} banners={bannersForDisplay} onSelect={(city) => router.push({ pathname: '/catalog', params: { city } })} /> : null}
            {banners.isError ? <View style={styles.inset}><PillButton compact variant="ghost" label="Retry featured collections" onPress={() => void banners.refetch()} /></View> : null}
            {cityPhotos.length > 0 ? (
              <View style={styles.section}>
                <ThemedText accessibilityRole="header" type="default" style={styles.heading}>Popular Destinations</ThemedText>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.shelf}>
                  {cityPhotos.slice(0, 12).map((item) => <PlacePhotoCard key={item.city.slug} title={item.city.name} image={item.primaryImageUrl} tall onPress={() => router.push({ pathname: '/catalog', params: { city: item.city.slug } })} />)}
                </ScrollView>
              </View>
            ) : null}
            {recommended.length > 0 ? (
              <View style={styles.section}>
                <ThemedText accessibilityRole="header" type="default" style={styles.heading}>Recommended for you</ThemedText>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.shelf}>
                  {recommended.map((item) => <PlacePhotoCard key={`recommended-${item.id}`} title={item.name} detail={item.city.name || item.category.name} image={item.primaryImageUrl} credit={placeCredit(item)} heroEntityId={item.providerReference ? undefined : item.id} tall onPress={() => openPlaceDetails(item)} />)}
                </ScrollView>
              </View>
            ) : null}
            <View style={styles.section}>
              <ThemedText accessibilityRole="header" type="default" style={styles.heading}>Attractions</ThemedText>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.shelf}>
                {catalog.slice(0, 12).map((item) => <PlacePhotoCard key={item.id} title={item.name} image={item.primaryImageUrl} credit={placeCredit(item)} heroEntityId={item.providerReference ? undefined : item.id} tall onPress={() => openPlaceDetails(item)} />)}
              </ScrollView>
            </View>
          </>
        ) : (
          <View style={styles.results}>
            <ThemedText type="subtitle" accessibilityRole="header">Places</ThemedText>
            {catalog.map((item) => <PlacePhotoCard key={item.id} title={item.name} detail={item.city.name || item.formattedAddress || item.attribution?.join(', ')} image={item.primaryImageUrl} credit={placeCredit(item)} heroEntityId={item.providerReference ? undefined : item.id} onPress={() => openPlaceDetails(item)} />)}
            {query && !places.isFetching && !places.isError && catalog.length === 0 ? <ThemedText themeColor="textSecondary">No matching places.</ThemedText> : null}
            <ThemedText type="subtitle" accessibilityRole="header">Travelers</ThemedText>
            {travelers.data?.users.map((user) => (
              <Pressable key={user.id} accessibilityRole="link" onPress={() => router.push(`/user/${user.id}`)} style={[styles.person, { borderColor: theme.borderSubtle }]}>
                <Avatar name={user.name} uri={user.avatarUrl} size={38} />
                <View style={styles.personCopy}>
                  <ThemedText type="smallBold" style={styles.personName} numberOfLines={1}>{user.name}</ThemedText>
                  {user.email ? <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>{user.email}</ThemedText> : null}
                </View>
                <Ionicons name="chevron-forward" color={theme.textSecondary} size={17} />
              </Pressable>
            ))}
            {travelers.isError ? <PillButton compact variant="ghost" label="Retry travelers" onPress={() => void travelers.refetch()} /> : null}
            {query && !travelers.isFetching && !travelers.isError && !travelers.data?.users.length ? <ThemedText themeColor="textSecondary">No matching travelers.</ThemedText> : null}
          </View>
        )}
        {places.isPending ? <View style={styles.inset}><LoadingSection for="places" /></View> : null}
        {places.isError ? <View style={styles.inset}><PillButton variant="ghost" label="Retry places" onPress={() => void places.refetch()} /></View> : null}
        {places.isFetchingNextPage ? <View style={styles.inset}><LoadingSection for="places" /></View> : null}
        {places.isFetchNextPageError ? <View style={styles.inset}><PillButton variant="ghost" label="Load more places" onPress={() => void places.fetchNextPage()} /></View> : null}
      </ScrollView>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Explore the map"
        onPress={() => router.push('/(tabs)/explore')}
        style={[styles.mapButton, { backgroundColor: theme.accent }, Shadows.fab]}
      >
        <Ionicons name="map-outline" size={24} color={BRAND_COLORS.charcoal} />
      </Pressable>
    </SafeAreaView>
  );
}

function BannerCarousel({ banners, onSelect }: { banners: DiscoveryBanner[]; onSelect: (city: string) => void }) {
  const { width } = useWindowDimensions();
  const theme = useTheme();
  const [selected, setSelected] = useState(0);
  const reducedMotion = useReducedMotion();
  const data = banners.map((item) => ({ ...item, image: { uri: item.imageUrl } }));
  const active = Math.min(selected, banners.length - 1);
  return (
    <View style={styles.banners}>
      <ScaleCarousel
        data={data}
        keyExtractor={(item) => item.id}
        itemWidth={Math.min(width - 20, 440)}
        itemHeight={Math.min(232, Math.max(210, width * 0.62))}
        spacing={5}
        scaleRange={[1.13, 1, 1.13]}
        rotationRange={[0, 0, 0]}
        onIndexChange={setSelected}
        renderItem={({ item }) => (
          <Pressable accessibilityRole="link" accessibilityLabel={item.title} onPress={() => onSelect(item.citySlug)} style={styles.banner}>
            <View style={styles.bannerBadge}>
              <Ionicons name={bannerIcons[item.icon]} size={13} color="#111" />
              {item.badge ? <ThemedText type="smallBold" style={styles.badgeText}>{item.badge}</ThemedText> : null}
            </View>
            <ThemedText accessibilityRole="header" style={styles.bannerTitle} numberOfLines={2}>{item.title}</ThemedText>
            {item.description ? <ThemedText type="small" style={styles.bannerDescription} numberOfLines={2}>{item.description}</ThemedText> : null}
            <View style={styles.bannerAction}>
              <ThemedText type="smallBold" style={styles.bannerActionText}>Explore collection</ThemedText>
              <Ionicons name="arrow-forward" size={13} color="#15171A" />
            </View>
          </Pressable>
        )}
      />
      <View style={styles.pagination} accessible accessibilityLiveRegion="polite"
        accessibilityLabel={`Collection ${active + 1} of ${banners.length}, ${banners[active].title}`}>
        <View style={[styles.pageSide, styles.pageLeft]} importantForAccessibility="no-hide-descendants">
          {Array.from({ length: Math.floor(banners.length / 2) }, (_, index) =>
            <View key={index} style={[styles.dot, { backgroundColor: theme.textSecondary }]} />)}
        </View>
        <View style={styles.page} importantForAccessibility="no-hide-descendants">
          <Animated.View key={banners[active].id} entering={reducedMotion ? undefined : ZoomIn.duration(200)}>
            <AnimatedBannerIcon icon={banners[active].icon} color={theme.text} />
          </Animated.View>
        </View>
        <View style={styles.pageSide} importantForAccessibility="no-hide-descendants">
          {Array.from({ length: Math.ceil(banners.length / 2) - 1 }, (_, index) =>
            <View key={index} style={[styles.dot, { backgroundColor: theme.textSecondary }]} />)}
        </View>
      </View>
    </View>
  );
}

function AnimatedBannerIcon({ icon, color }: { icon: DiscoveryBanner['icon']; color: string }) {
  const progress = useSharedValue(0);
  const reducedMotion = useReducedMotion();
  useEffect(() => {
    if (reducedMotion) {
      progress.value = 0;
      return;
    }
    progress.value = withRepeat(withTiming(1, { duration: icon === 'winter' ? 2600 : 1500 }), -1, true);
    return () => cancelAnimation(progress);
  }, [icon, progress, reducedMotion]);
  const motion = useAnimatedStyle(() => {
    if (reducedMotion) return {};
    if (icon === 'winter') return { transform: [{ rotate: `${(progress.value - 0.5) * 30}deg` }] };
    if (icon === 'desert') return { transform: [{ scale: 0.92 + progress.value * 0.12 }] };
    if (icon === 'coast') return { transform: [{ translateY: (progress.value - 0.5) * 4 }] };
    return { transform: [{ rotate: `${(progress.value - 0.5) * 12}deg` }] };
  });
  return <Animated.View style={motion}><Ionicons name={bannerIcons[icon]} size={19} color={color} /></Animated.View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  search: { paddingHorizontal: Spacing.three, paddingTop: Spacing.one, paddingBottom: Spacing.two },
  content: { paddingBottom: BottomTabInset + Spacing.four, gap: Spacing.four },
  mapButton: {
    position: 'absolute',
    right: Spacing.four,
    bottom: BottomTabInset + Spacing.two,
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inset: { paddingHorizontal: 12 },
  section: { gap: Spacing.three },
  heading: { paddingHorizontal: 12, fontWeight: '800', fontSize: 17 },
  shelf: { gap: 8, paddingHorizontal: 10 },
  results: { gap: Spacing.three, paddingHorizontal: 12 },
  person: { minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  personCopy: { flex: 1, minWidth: 0 },
  personName: { flex: 1 },
  banners: { gap: 3 },
  banner: { ...StyleSheet.absoluteFill, margin: 5, paddingHorizontal: 16, paddingVertical: 10, justifyContent: 'center', alignItems: 'flex-start', gap: 4, borderRadius: 20, backgroundColor: '#11111158' },
  bannerBadge: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fffe', gap: 4, paddingHorizontal: 7, borderRadius: 8 },
  badgeText: { color: '#111', fontSize: 10 },
  bannerTitle: { color: '#fff', fontSize: 25, lineHeight: 29, fontWeight: '800', maxWidth: '78%' },
  bannerDescription: { color: '#fff', maxWidth: '76%' },
  bannerAction: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 9, paddingVertical: 5, backgroundColor: '#fff', borderRadius: 9, overflow: 'hidden' },
  bannerActionText: { color: '#15171A' },
  pagination: { flexDirection: 'row', alignItems: 'center', paddingVertical: 6 },
  page: { width: 32, height: 28, alignItems: 'center', justifyContent: 'center' },
  pageSide: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  pageLeft: { justifyContent: 'flex-end' },
  dot: { width: 5, height: 5, borderRadius: 3, opacity: 0.5 },
});
