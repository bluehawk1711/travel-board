import { LoadingSection } from '@/components/ui/loading-section';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { AddToBoardModal } from '@/components/board/add-place-to-board';
import { PlaceFilterSheet } from '@/components/discovery/place-filter-sheet';
import { PlacePhotoCard } from '@/components/discovery/place-photo-card';
import { ThemedText } from '@/components/themed-text';
import { IconButton } from '@/components/ui/icon-button';
import { PillButton } from '@/components/ui/pill-button';
import { EmptySection } from '@/components/ui/empty-section';
import { BottomTabInset, Spacing } from '@/constants/theme';
import { useResolvedScheme, useTheme } from '@/hooks/use-theme';
import { api, asPlaceResult } from '@/lib/api';
import { queryKeys } from '@/lib/query-keys';
import { hapticFeedback } from '@/lib/haptics';
import type { CatalogPlace } from '@/lib/types';

export default function HomeScreen() {
  const theme = useTheme();
  const dark = useResolvedScheme() === 'dark';
  const router = useRouter();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [category, setCategory] = useState<string | null>(null);
  const [grid, setGrid] = useState(false);
  const [saving, setSaving] = useState<CatalogPlace | null>(null);
  const meQuery = useQuery({ queryKey: queryKeys.me(), queryFn: api.me });
  const me = meQuery.data?.user;
  const homeBase = me?.homeBase?.trim() ?? '';
  const unread = useQuery({ queryKey: queryKeys.unreadNotifications(), queryFn: api.getUnreadNotificationCount }).data?.unreadCount ?? 0;
  const PAGE_SIZE = 20;
  const providerQuery = homeBase
    ? `popular attractions in ${homeBase}`
    : 'popular places in India';
  const places = useInfiniteQuery({
    queryKey: ['catalog', 'inspiration', homeBase],
    enabled: meQuery.isSuccess || meQuery.isError,
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam, signal }) => {
      if (pageParam) {
        const page = await api.discoverCatalogPlaces(
          providerQuery,
          { maxResults: PAGE_SIZE, pageToken: pageParam },
          signal,
        );
        return { items: page.items, nextPageToken: page.nextPageToken };
      }
      const [local, provider] = await Promise.allSettled([
        api.getCatalogPlaces({ limit: 50 }, signal),
        api.discoverCatalogPlaces(providerQuery, { maxResults: PAGE_SIZE }, signal),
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
  const all = places.data?.pages.flatMap((page) => page.items) ?? [];
  const categories = [...new Map(all.map((place) => [place.category.slug, place.category])).values()];
  const visible = category ? all.filter((place) => place.category.slug === category) : all;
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
  const wordmark = dark ? require('@/assets/brand/logo-horizontal-light.png') : require('@/assets/brand/logo-horizontal-dark.png');
  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top', 'left', 'right']}>
      <FlatList
        key={grid ? 'grid' : 'single'}
        numColumns={grid ? 2 : 1}
        columnWrapperStyle={grid ? styles.columns : undefined}
        data={visible}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        showsVerticalScrollIndicator={false}
        onEndReached={() => {
          if (places.hasNextPage && !places.isFetchingNextPage) void places.fetchNextPage();
        }}
        onEndReachedThreshold={0.6}
        refreshControl={<RefreshControl refreshing={places.isRefetching} onRefresh={() => { void places.refetch(); }} />}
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
              <ThemedText type="subtitle" accessibilityRole="header">{greeting}{firstName ? `, ${firstName}` : ''}.</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">Find places worth a trip.</ThemedText>
            </View>
            <View style={styles.brandRow}>
              <ThemedText type="default" style={styles.heading} accessibilityRole="header">Inspirations</ThemedText>
              <View style={styles.actions}>
                <IconButton icon={grid ? 'square-outline' : 'grid-outline'} label={grid ? 'Show single cards' : 'Show two-column grid'}
                  onPress={() => { hapticFeedback('selection'); setGrid((value) => !value); }} />
                <IconButton icon="options-outline" label="Filter places" onPress={() => setFiltersOpen(true)} />
              </View>
            </View>
          </View>
        )}
        renderItem={({ item }) => (
          <View style={grid ? styles.gridCell : styles.singleCell}>
            <PlacePhotoCard
              title={item.name}
              detail={item.category.name}
              location={`${item.city.name}${item.region?.name ? `, ${item.region.name}` : ''}`}
              image={item.primaryImageUrl}
              heroEntityId={item.providerReference ? undefined : item.id}
              featured
              compact={grid}
              onPress={() => openPlaceDetails(item)}
              onSave={() => setSaving(item)}
            />
          </View>
        )}
        ListEmptyComponent={places.isError
          ? <PillButton variant="ghost" label="Retry places" onPress={() => void places.refetch()} />
          : places.isPending ? <LoadingSection for={grid ? 'places' : 'feed'} grid={grid} /> : <EmptySection icon="search-outline" title="No matching places" />}
        ListFooterComponent={places.isFetchingNextPage
          ? <LoadingSection for="places" />
          : places.isFetchNextPageError
            ? <PillButton variant="ghost" label="Load more places" onPress={() => void places.fetchNextPage()} />
            : null}
      />
      <PlaceFilterSheet
        visible={filtersOpen}
        options={categories.map((item) => ({ value: item.slug, label: item.name }))}
        value={category}
        onChange={setCategory}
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
  logo: { width: 112, height: 31 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  unread: { position: 'absolute', top: 7, right: 7, width: 8, height: 8, borderRadius: 4 },
  greeting: { gap: 2 },
  heading: { fontWeight: '800' },
});
