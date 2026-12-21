import { LoadingSection } from '@/components/ui/loading-section';
import { EmptySection } from '@/components/ui/empty-section';
import { Ionicons } from '@/components/ui/brand-icons';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AddToBoardModal } from '@/components/board/add-place-to-board';
import { PlaceDetailScreen } from '@/components/catalog/place-detail-screen';
import { ScreenHeader } from '@/components/premium/screen-header';
import { AnimatedScrollView } from '@/components/reacticx/parallax-header';
import { ThemedText } from '@/components/themed-text';
import { PillButton } from '@/components/ui/pill-button';
import { SearchField } from '@/components/ui/search-field';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api, asPlaceResult, providerSuggestionAsCatalogPlace } from '@/lib/api';
import type { ProviderPlaceReference } from '@/lib/types';

export default function CatalogScreen() {
  const { city, place, date, provider } = useLocalSearchParams<{
    city?: string;
    place?: string;
    date?: string;
    provider?: string;
  }>();
  const theme = useTheme();
  const providerReference = parseProviderReference(provider);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.background }]} edges={['top', 'bottom']}>
      {providerReference ? (
        <ProviderPlaceDetail
          key={`${providerReference.provider}:${providerReference.providerId}:${providerReference.sessionId}`}
          reference={providerReference}
        />
      ) : place ? <PlaceDetailScreen key={place} id={place} date={date} /> : <CatalogList key={city ?? 'all'} city={city} />}
    </SafeAreaView>
  );
}

function parseProviderReference(value?: string): (ProviderPlaceReference & { sessionId: string }) | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value) as Partial<ProviderPlaceReference & { sessionId: string }>;
    if (
      typeof parsed.provider !== 'string' ||
      typeof parsed.providerId !== 'string' ||
      typeof parsed.providerType !== 'string' ||
      typeof parsed.sessionId !== 'string'
    ) return null;
    return parsed as ProviderPlaceReference & { sessionId: string };
  } catch {
    return null;
  }
}

function ProviderPlaceDetail({ reference }: { reference: ProviderPlaceReference & { sessionId: string } }) {
  const theme = useTheme();
  const [pickerOpen, setPickerOpen] = useState(false);
  const place = useQuery({
    queryKey: ['catalog', 'provider-detail', reference.provider, reference.providerId, reference.sessionId],
    queryFn: ({ signal }) => api.getProviderPlaceDetails(reference, reference.sessionId, signal),
    staleTime: 0,
    gcTime: 0,
  });
  const item = place.data ? providerSuggestionAsCatalogPlace(place.data, reference.sessionId) : null;

  return (
    <>
      <ScreenHeader title={item?.city.name ?? 'Place'} divider />
      {item ? (
        <AnimatedScrollView contentContainerStyle={styles.list}>
          <View style={[styles.providerHero, { borderColor: theme.borderSubtle, backgroundColor: theme.surfaceCard }]}>
            <Ionicons name="location-outline" size={46} color={theme.primary} />
            <ThemedText type="smallBold" themeColor="textSecondary">{item.category.name}</ThemedText>
          </View>
          <View style={styles.placeHeading}>
            <ThemedText type="title" accessibilityRole="header" style={styles.title}>{item.name}</ThemedText>
            <View style={styles.locationLine}>
              <Ionicons name="location-outline" size={17} color={theme.textSecondary} />
              <ThemedText type="smallBold" themeColor="textSecondary">
                {item.formattedAddress ?? item.city.name}
              </ThemedText>
            </View>
            <View style={styles.tagRow}>
              <View style={[styles.categoryTag, { backgroundColor: theme.primaryContainer }]}>
                <ThemedText type="smallBold">{item.category.name}</ThemedText>
              </View>
              {item.region?.name ? (
                <View style={[styles.categoryTag, { backgroundColor: theme.backgroundElement }]}>
                  <ThemedText type="small">{item.region.name}</ThemedText>
                </View>
              ) : null}
            </View>
          </View>
          <PillButton label="Add to Board" onPress={() => setPickerOpen(true)} />
          <View style={[styles.detailCard, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
            <ThemedText type="smallBold">Place information</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              Details supplied by {item.attribution?.join(', ') || reference.provider}.
            </ThemedText>
            {item.coordinatesAvailable ? (
              <ThemedText type="small" themeColor="textSecondary">
                {item.latitude.toFixed(5)}, {item.longitude.toFixed(5)}
              </ThemedText>
            ) : null}
          </View>
          <ThemedText type="small" themeColor="textSecondary">
            No photo was returned by the selected place provider.
          </ThemedText>
        </AnimatedScrollView>
      ) : place.isPending ? (
        <View style={styles.list}><LoadingSection for="place" /></View>
      ) : (
        <View style={styles.list}>
          <CatalogStatus loading={false} failed={place.isError} retry={() => void place.refetch()} empty="This place is unavailable." />
        </View>
      )}
      <AddToBoardModal visible={pickerOpen} place={item ? asPlaceResult(item) : null} onClose={() => setPickerOpen(false)} />
    </>
  );
}

function CatalogList({ city }: { city?: string }) {
  const router = useRouter();
  const [input, setInput] = useState('');
  const [q, setQuery] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => setQuery(input.trim()), 275);
    return () => clearTimeout(timer);
  }, [input]);

  const destination = useQuery({
    queryKey: ['catalog', 'city', city],
    queryFn: ({ signal }) => api.getCatalogDestination(city!, signal),
    enabled: Boolean(city),
  });
  const destinations = useInfiniteQuery({
    queryKey: ['catalog', 'cities'],
    queryFn: ({ pageParam, signal }) => api.getCatalogDestinations(pageParam, signal),
    initialPageParam: 0,
    getNextPageParam: (page) => page.nextOffset ?? undefined,
    enabled: !city && !q,
  });
  const places = useInfiniteQuery({
    queryKey: ['catalog', 'places', city, q],
    queryFn: ({ pageParam, signal }) => api.getCatalogPlaces({ city, q, offset: pageParam, limit: 20 }, signal),
    initialPageParam: 0,
    getNextPageParam: (page) => page.nextOffset ?? undefined,
  });
  const rows = places.data?.pages.flatMap((page) => page.items) ?? [];
  const cities = destinations.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <>
      <ScreenHeader title={destination.data?.name ?? 'Discover places'} divider />
      <FlatList
        data={rows}
        keyExtractor={(item) => item.id}
        style={styles.safe}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={(
          <View style={styles.section}>
            <SearchField value={input} onChangeText={setInput} placeholder={destination.data ? `Search ${destination.data.name}` : 'Search places and cities'} />
            {destination.data?.coverImageUrl ? <Image source={destination.data.coverImageUrl} style={styles.hero} contentFit="cover" /> : null}
            {destination.data?.description ? <ThemedText>{destination.data.description}</ThemedText> : null}
            {!city && !q ? (
              <>
                <ThemedText type="subtitle" accessibilityRole="header">Destinations</ThemedText>
                <View style={styles.cities}>
                  {cities.map((item) => (
                    <PillButton key={item.slug} label={item.name} variant="secondary" onPress={() => router.push({ pathname: '/catalog', params: { city: item.slug } })} />
                  ))}
                  {destinations.hasNextPage ? <PillButton label="More destinations" variant="ghost" loading={destinations.isFetchingNextPage} onPress={() => void destinations.fetchNextPage()} /> : null}
                  {destinations.isError ? <PillButton label="Retry destinations" variant="ghost" onPress={() => void destinations.refetch()} /> : null}
                  {destinations.isPending ? <LoadingSection for="destinations" /> : null}
                </View>
              </>
            ) : null}
            <ThemedText type="subtitle" accessibilityRole="header">{q ? 'Search results' : 'Places to visit'}</ThemedText>
          </View>
        )}
        ListEmptyComponent={<CatalogStatus loading={places.isPending} failed={places.isError} retry={() => void places.refetch()} empty="No places found." />}
        ListFooterComponent={places.hasNextPage ? <PillButton label="More places" variant="ghost" loading={places.isFetchingNextPage} onPress={() => void places.fetchNextPage()} /> : null}
        renderItem={({ item }) => (
          <CatalogRow
            name={item.name}
            subtitle={`${item.city.name} · ${item.category.name}`}
            image={item.primaryImageUrl}
            onPress={() => router.push({ pathname: '/catalog', params: { place: item.id } })}
          />
        )}
      />
    </>
  );
}

function CatalogStatus({ loading, failed, retry, empty }: { loading: boolean; failed: boolean; retry: () => void; empty: string }) {
  if (failed) return <PillButton label="Retry places" variant="ghost" onPress={retry} />;
  if (loading) return <LoadingSection for="places" />;
  return <EmptySection icon="location-outline" title={empty} />;
}

function CatalogRow({ name, subtitle, image, onPress }: { name: string; subtitle: string; image: string | null; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable accessibilityRole="link" accessibilityLabel={`${name}, ${subtitle}`} onPress={onPress} style={[styles.row, { borderColor: theme.borderSubtle }]}>
      <View style={[styles.thumbnail, { backgroundColor: theme.backgroundElement }]}>
        {image ? <Image source={image} style={StyleSheet.absoluteFill} contentFit="cover" /> : <Ionicons name="location-outline" size={22} color={theme.primary} />}
      </View>
      <View style={styles.rowCopy}>
        <ThemedText type="smallBold">{name}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">{subtitle}</ThemedText>
      </View>
      <Ionicons name="chevron-forward" size={16} color={theme.textSecondary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  list: { padding: Spacing.four, paddingBottom: Spacing.six, rowGap: Spacing.three },
  section: { gap: Spacing.three },
  cities: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  row: { flexDirection: 'row', gap: Spacing.three, alignItems: 'center', paddingBottom: Spacing.three, borderBottomWidth: StyleSheet.hairlineWidth },
  rowCopy: { flex: 1, gap: Spacing.one },
  thumbnail: { width: 72, height: 60, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  hero: { width: '100%', aspectRatio: 1.45, borderRadius: Radius.lg },
  providerHero: { width: '100%', aspectRatio: 1.75, borderRadius: Radius.lg, borderWidth: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.two },
  title: { fontSize: 34, lineHeight: 40 },
  placeHeading: { gap: Spacing.two },
  locationLine: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.one },
  categoryTag: { paddingHorizontal: Spacing.two, paddingVertical: Spacing.one, borderRadius: Radius.full },
  detailCard: { padding: Spacing.three, borderRadius: Radius.lg, borderWidth: 1, gap: Spacing.two },
});
