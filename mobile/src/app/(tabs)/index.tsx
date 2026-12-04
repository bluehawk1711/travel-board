import { LoadingSection } from '@/components/ui/loading-section';
import { BottomSheet, Host, RNHostView } from '@expo/ui';
import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { AddToBoardModal } from '@/components/board/add-place-to-board';
import { PlacePhotoCard } from '@/components/discovery/place-photo-card';
import { ThemedText } from '@/components/themed-text';
import { IconButton } from '@/components/ui/icon-button';
import { Chip, PillButton } from '@/components/ui/pill-button';
import { BottomTabInset, Spacing } from '@/constants/theme';
import { useResolvedScheme, useTheme } from '@/hooks/use-theme';
import { api, asPlaceResult } from '@/lib/api';
import { queryKeys } from '@/lib/query-keys';
import type { CatalogPlace } from '@/lib/types';

export default function HomeScreen() {
  const theme = useTheme();
  const dark = useResolvedScheme() === 'dark';
  const router = useRouter();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [category, setCategory] = useState<string | null>(null);
  const [saving, setSaving] = useState<CatalogPlace | null>(null);
  const me = useQuery({ queryKey: queryKeys.me(), queryFn: api.me }).data?.user;
  const unread = useQuery({ queryKey: queryKeys.unreadNotifications(), queryFn: api.getUnreadNotificationCount }).data?.unreadCount ?? 0;
  const places = useQuery({
    queryKey: ['catalog', 'home-inspiration'],
    queryFn: ({ signal }) => api.getCatalogPlaces({ limit: 50 }, signal),
    staleTime: 60_000,
  });
  const all = places.data?.items ?? [];
  const categories = [...new Map(all.map((place) => [place.category.slug, place.category])).values()];
  const visible = category ? all.filter((place) => place.category.slug === category) : all;
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const firstName = me?.name.trim().split(/\s+/)[0];
  const wordmark = dark ? require('@/assets/brand/logo-horizontal-light.png') : require('@/assets/brand/logo-horizontal-dark.png');
  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top', 'left', 'right']}>
      <FlatList
        data={visible}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={places.isRefetching} onRefresh={() => void places.refetch()} />}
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
              <IconButton icon="options-outline" label="Filter places" onPress={() => setFiltersOpen(true)} />
            </View>
          </View>
        )}
        renderItem={({ item }) => (
          <View>
            <PlacePhotoCard title={item.name} detail={item.city.name} image={item.primaryImageUrl} onPress={() => router.push({ pathname: '/catalog', params: { place: item.id } })} />
            <IconButton icon="bookmark-outline" label={`Save ${item.name} to a board`} color="#fff" backgroundColor="#11111186" style={styles.save} onPress={() => setSaving(item)} />
          </View>
        )}
        ListEmptyComponent={places.isError
          ? <PillButton variant="ghost" label="Retry places" onPress={() => void places.refetch()} />
          : places.isPending ? <LoadingSection for="places" /> : <ThemedText themeColor="textSecondary">No places match this filter.</ThemedText>}
      />
      {filtersOpen ? (
        <Host matchContents>
          <BottomSheet isPresented onDismiss={() => setFiltersOpen(false)} snapPoints={['half', 'full']} containerColor={theme.background}>
            <RNHostView>
              <ScrollView contentContainerStyle={styles.sheet}>
                <ThemedText type="subtitle" accessibilityRole="header">Filter places</ThemedText>
                <View style={styles.filters}>
                  <Chip label="All places" active={category === null} onPress={() => setCategory(null)} />
                  {categories.map((item) => <Chip key={item.slug} label={item.name} active={category === item.slug} onPress={() => setCategory(item.slug)} />)}
                </View>
                <PillButton label="Show places" onPress={() => setFiltersOpen(false)} />
              </ScrollView>
            </RNHostView>
          </BottomSheet>
        </Host>
      ) : null}
      <AddToBoardModal visible={saving != null} place={saving ? asPlaceResult(saving) : null} onClose={() => setSaving(null)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  list: { paddingHorizontal: 14, paddingBottom: BottomTabInset + Spacing.four, gap: Spacing.three },
  header: { gap: Spacing.three, paddingTop: Spacing.three },
  brandRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  logo: { width: 112, height: 31 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  unread: { position: 'absolute', top: 7, right: 7, width: 8, height: 8, borderRadius: 4 },
  greeting: { gap: 2 },
  heading: { fontWeight: '800' },
  save: { position: 'absolute', right: 9, top: 9 },
  sheet: { padding: Spacing.four, gap: Spacing.four },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
});
