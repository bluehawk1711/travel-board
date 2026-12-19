import { LoadingSection } from '@/components/ui/loading-section';
import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { AddToBoardModal } from '@/components/board/add-place-to-board';
import { AppSheet } from '@/components/ui/app-sheet';
import { PlacePhotoCard } from '@/components/discovery/place-photo-card';
import { ExperienceCard } from '@/components/experiences/experience-card';
import { ThemedText } from '@/components/themed-text';
import { IconButton } from '@/components/ui/icon-button';
import { PillButton } from '@/components/ui/pill-button';
import { AppSelect } from '@/components/ui/app-select';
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
  const me = useQuery({ queryKey: queryKeys.me(), queryFn: api.me }).data?.user;
  const unread = useQuery({ queryKey: queryKeys.unreadNotifications(), queryFn: api.getUnreadNotificationCount }).data?.unreadCount ?? 0;
  const places = useQuery({
    queryKey: ['catalog', 'home-inspiration'],
    queryFn: ({ signal }) => api.getCatalogPlaces({ limit: 50 }, signal),
    staleTime: 60_000,
  });
  const experiences = useQuery({
    queryKey: queryKeys.experiences.feed(),
    queryFn: ({ signal }) => api.getExperiences({ limit: 6 }, signal),
    staleTime: 30_000,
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
        key={grid ? 'grid' : 'single'}
        numColumns={grid ? 2 : 1}
        columnWrapperStyle={grid ? styles.columns : undefined}
        data={visible}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={places.isRefetching || experiences.isRefetching} onRefresh={() => { void places.refetch(); void experiences.refetch(); }} />}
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
            <View style={styles.experienceSection}>
              <View style={styles.brandRow}>
                <ThemedText type="default" style={styles.heading} accessibilityRole="header">Experiences</ThemedText>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="See all experiences"
                  hitSlop={8}
                  onPress={() => router.push('/experiences' as Href)}
                >
                  <ThemedText type="smallBold" themeColor="textSecondary">See all</ThemedText>
                </Pressable>
              </View>
              {experiences.isPending ? (
                <LoadingSection for="following" compact />
              ) : experiences.isError ? (
                <View style={styles.experienceEmpty}>
                  <ThemedText type="small" themeColor="textSecondary">Couldn’t load traveler tips.</ThemedText>
                  <PillButton compact variant="ghost" label="Retry" onPress={() => void experiences.refetch()} />
                </View>
              ) : (experiences.data?.items.length ?? 0) === 0 ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Share an experience"
                  onPress={() => router.push('/experience/new' as Href)}
                  style={[styles.experienceEmpty, { backgroundColor: theme.backgroundElement, borderColor: theme.borderSubtle }]}
                >
                  <ThemedText type="smallBold">Share one useful thing about a place.</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">Help someone else plan their next stop.</ThemedText>
                </Pressable>
              ) : (
                <FlatList
                  horizontal
                  data={experiences.data?.items ?? []}
                  keyExtractor={(item) => item.id}
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.experienceRow}
                  renderItem={({ item }) => <ExperienceCard post={item} compact />}
                />
              )}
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
              heroEntityId={item.id}
              featured
              compact={grid}
              onPress={() => router.push({ pathname: '/catalog', params: { place: item.id } })}
              onSave={() => setSaving(item)}
            />
          </View>
        )}
        ListEmptyComponent={places.isError
          ? <PillButton variant="ghost" label="Retry places" onPress={() => void places.refetch()} />
          : places.isPending ? <LoadingSection for={grid ? 'places' : 'feed'} grid={grid} /> : <EmptySection icon="search-outline" title="No matching places" />}
      />
      <AppSheet visible={filtersOpen} title="Filter places" onClose={() => setFiltersOpen(false)}>
        <AppSelect label="Category" value={category ?? ''} onChange={(value) => setCategory(value || null)}
          options={[{ value: '', label: 'All places' }, ...categories.map((item) => ({ value: item.slug, label: item.name }))]} />
        <PillButton label="Show places" onPress={() => setFiltersOpen(false)} />
      </AppSheet>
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
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  experienceSection: { gap: Spacing.two },
  experienceRow: { gap: Spacing.three, paddingRight: Spacing.four },
  experienceEmpty: {
    gap: Spacing.two,
    padding: Spacing.three,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'flex-start',
  },
});
