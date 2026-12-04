import { LoadingSection } from '@/components/ui/loading-section';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { DiscoveryBanner } from '@travel-board/shared';

import { Avatar } from '@/components/avatar';
import { DiscoverySearchField } from '@/components/discovery/discovery-search-field';
import { PlacePhotoCard } from '@/components/discovery/place-photo-card';
import { ScaleCarousel } from '@/components/reacticx/scale-carousel';
import { ThemedText } from '@/components/themed-text';
import { Ionicons } from '@/components/ui/brand-icons';
import { PillButton } from '@/components/ui/pill-button';
import { BottomTabInset, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api } from '@/lib/api';

const bannerIcons: Record<DiscoveryBanner['icon'], keyof typeof Ionicons.glyphMap> = {
  winter: 'snow-outline', desert: 'sunny-outline', coast: 'water-outline', adventure: 'trail-sign-outline',
};

export default function SearchScreen() {
  const theme = useTheme();
  const router = useRouter();
  const [input, setInput] = useState('');
  const [query, setQuery] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setQuery(input.trim().slice(0, 120)), 280);
    return () => clearTimeout(timer);
  }, [input]);

  const places = useQuery({
    queryKey: ['catalog', 'mobile-search', query],
    queryFn: ({ signal }) => api.getCatalogPlaces({ q: query, limit: query ? 24 : 50 }, signal),
    staleTime: 60_000,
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
  const catalog = places.data?.items ?? [];
  const cityPhotos = [...new Map(catalog.filter((item) => item.primaryImageUrl).reverse().map((item) => [item.city.slug, item])).values()];
  const featured = ['Jaipur', 'Jodhpur', 'Udaipur'];
  const cityOrder = (name: string) => {
    const index = featured.indexOf(name);
    return index < 0 ? featured.length : index;
  };
  cityPhotos.sort((left, right) => cityOrder(left.city.name) - cityOrder(right.city.name));
  const openPlace = (id: string) => router.push({ pathname: '/catalog', params: { place: id } });

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top', 'left', 'right']}>
      <View style={styles.search}><DiscoverySearchField value={input} onChangeText={setInput} placeholder="Search place, outing spot or user" /></View>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={places.isRefetching || banners.isRefetching} onRefresh={() => {
          void places.refetch();
          void banners.refetch();
          if (query) void travelers.refetch();
        }} />}
      >
        {!input.trim() ? (
          <>
            {banners.data?.length ? <BannerCarousel banners={banners.data} onSelect={(city) => router.push({ pathname: '/catalog', params: { city } })} /> : null}
            {banners.isError ? <View style={styles.inset}><PillButton compact variant="ghost" label="Retry featured collections" onPress={() => void banners.refetch()} /></View> : null}
            {cityPhotos.length > 0 ? (
              <View style={styles.section}>
                <ThemedText accessibilityRole="header" type="default" style={styles.heading}>Popular Destinations</ThemedText>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.shelf}>
                  {cityPhotos.slice(0, 12).map((item) => <PlacePhotoCard key={item.city.slug} title={item.city.name} image={item.primaryImageUrl} tall onPress={() => router.push({ pathname: '/catalog', params: { city: item.city.slug } })} />)}
                </ScrollView>
              </View>
            ) : null}
            <View style={styles.section}>
              <ThemedText accessibilityRole="header" type="default" style={styles.heading}>Attractions</ThemedText>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.shelf}>
                {catalog.slice(0, 12).map((item) => <PlacePhotoCard key={item.id} title={item.name} image={item.primaryImageUrl} tall onPress={() => openPlace(item.id)} />)}
              </ScrollView>
            </View>
            <View style={styles.inset}><PillButton variant="ghost" label="Explore the map" onPress={() => router.push('/(tabs)/explore')} /></View>
          </>
        ) : (
          <View style={styles.results}>
            <ThemedText type="subtitle" accessibilityRole="header">Places</ThemedText>
            {catalog.map((item) => <PlacePhotoCard key={item.id} title={item.name} detail={item.city.name} image={item.primaryImageUrl} onPress={() => openPlace(item.id)} />)}
            {query && !places.isFetching && !places.isError && catalog.length === 0 ? <ThemedText themeColor="textSecondary">No matching places.</ThemedText> : null}
            <ThemedText type="subtitle" accessibilityRole="header">Travelers</ThemedText>
            {travelers.data?.users.map((user) => (
              <Pressable key={user.id} accessibilityRole="link" onPress={() => router.push(`/user/${user.id}`)} style={[styles.person, { borderColor: theme.borderSubtle }]}>
                <Avatar name={user.name} uri={user.avatarUrl} size={38} />
                <ThemedText type="smallBold" style={styles.personName}>{user.name}</ThemedText>
                <Ionicons name="chevron-forward" color={theme.textSecondary} size={17} />
              </Pressable>
            ))}
            {travelers.isError ? <PillButton compact variant="ghost" label="Retry travelers" onPress={() => void travelers.refetch()} /> : null}
            {query && !travelers.isFetching && !travelers.isError && !travelers.data?.users.length ? <ThemedText themeColor="textSecondary">No matching travelers.</ThemedText> : null}
          </View>
        )}
        {places.isPending ? <View style={styles.inset}><LoadingSection for="places" /></View> : null}
        {places.isError ? <View style={styles.inset}><PillButton variant="ghost" label="Retry places" onPress={() => void places.refetch()} /></View> : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function BannerCarousel({ banners, onSelect }: { banners: DiscoveryBanner[]; onSelect: (city: string) => void }) {
  const { width } = useWindowDimensions();
  const theme = useTheme();
  const [selected, setSelected] = useState(0);
  const data = banners.map((item) => ({ ...item, image: { uri: item.imageUrl } }));
  const active = Math.min(selected, banners.length - 1);
  return (
    <View style={styles.banners}>
      <ScaleCarousel
        data={data}
        keyExtractor={(item) => item.id}
        itemWidth={Math.min(width - 22, 420)}
        itemHeight={178}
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
            <ThemedText type="smallBold" style={styles.bannerAction}>Explore collection ?</ThemedText>
          </Pressable>
        )}
      />
      <View style={styles.pagination} accessibilityLabel={`Collection ${active + 1} of ${banners.length}`}>
        {banners.map((banner, index) => index === active ? (
          <Animated.View key={`active-${banner.id}`} entering={ZoomIn.springify()} style={styles.page}>
            <Ionicons name={bannerIcons[banner.icon]} size={16} color={theme.text} />
          </Animated.View>
        ) : (
          <Animated.View key={banner.id} entering={FadeIn} style={styles.page}><View style={[styles.dot, { backgroundColor: theme.textSecondary }]} /></Animated.View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  search: { paddingHorizontal: Spacing.three, paddingTop: Spacing.one, paddingBottom: Spacing.two },
  content: { paddingBottom: BottomTabInset + Spacing.four, gap: Spacing.four },
  inset: { paddingHorizontal: 12 },
  section: { gap: Spacing.three },
  heading: { paddingHorizontal: 12, fontWeight: '800', fontSize: 17 },
  shelf: { gap: 8, paddingHorizontal: 10 },
  results: { gap: Spacing.three, paddingHorizontal: 12 },
  person: { minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  personName: { flex: 1 },
  banners: { paddingLeft: 5, gap: 3 },
  banner: { ...StyleSheet.absoluteFill, margin: 5, paddingHorizontal: 16, paddingVertical: 10, justifyContent: 'center', alignItems: 'flex-start', gap: 4, borderRadius: 20, backgroundColor: '#11111158' },
  bannerBadge: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fffe', gap: 4, paddingHorizontal: 7, borderRadius: 8 },
  badgeText: { color: '#111', fontSize: 10 },
  bannerTitle: { color: '#fff', fontSize: 23, lineHeight: 26, fontWeight: '800', maxWidth: '78%' },
  bannerDescription: { color: '#fff', maxWidth: '76%' },
  bannerAction: { paddingHorizontal: 8, paddingVertical: 2, backgroundColor: '#fff', color: '#111', borderRadius: 9, overflow: 'hidden' },
  pagination: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center' },
  page: { width: 17, height: 20, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 5, height: 5, borderRadius: 3, opacity: 0.5 },
});
