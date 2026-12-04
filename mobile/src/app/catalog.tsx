import { LoadingSection } from '@/components/ui/loading-section';
import { Ionicons } from '@/components/ui/brand-icons';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, Linking, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AddToBoardModal } from '@/components/board/add-place-to-board';
import { PlacePlanning } from '@/components/catalog/place-planning';
import { ScreenHeader } from '@/components/premium/screen-header';
import { AnimatedScrollView } from '@/components/reacticx/parallax-header';
import { ThemedText } from '@/components/themed-text';
import { PillButton } from '@/components/ui/pill-button';
import { SearchField } from '@/components/ui/search-field';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api, asPlaceResult } from '@/lib/api';

export default function CatalogScreen() {
  const { city, place, date } = useLocalSearchParams<{ city?: string; place?: string; date?: string }>();
  const theme = useTheme();

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.background }]} edges={['top', 'bottom']}>
      {place ? <PlaceDetail key={place} id={place} date={date} /> : <CatalogList key={city ?? 'all'} city={city} />}
    </SafeAreaView>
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

function PlaceDetail({ id, date }: { id: string; date?: string }) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [linkFailed, setLinkFailed] = useState(false);
  const place = useQuery({ queryKey: ['catalog', 'place', id], queryFn: ({ signal }) => api.getCatalogPlace(id, signal) });
  const photos = useQuery({ queryKey: ['catalog', 'photos', id], queryFn: ({ signal }) => api.getCatalogPhotos(id, signal) });
  const item = place.data;
  const primaryPhoto = photos.data?.find((photo) => photo.primary);
  const openLink = async (url: string) => {
    setLinkFailed(false);
    if (!url.startsWith('https://')) { setLinkFailed(true); return; }
    await Linking.openURL(url).catch(() => setLinkFailed(true));
  };

  return (
    <>
      <ScreenHeader title={item?.city.name ?? 'Place'} divider />
      {item ? (
        <AnimatedScrollView
          headerImage={item.primaryImageUrl ? { uri: item.primaryImageUrl } : undefined}
          headerMaxHeight={item.primaryImageUrl ? 230 : 1}
          contentContainerStyle={styles.list}
        >
          <ThemedText type="title" accessibilityRole="header" style={styles.title}>{item.name}</ThemedText>
          <ThemedText type="smallBold">{item.city.name} · {item.category.name}</ThemedText>
          {item.description || item.shortDescription ? <ThemedText>{item.description ?? item.shortDescription}</ThemedText> : null}
          {item.formattedAddress ? <ThemedText themeColor="textSecondary">{item.formattedAddress}</ThemedText> : null}
          {item.tags?.length ? <ThemedText type="small" themeColor="textSecondary">{item.tags.join(' · ')}</ThemedText> : null}
          <View style={styles.section}>
            <ThemedText type="smallBold" accessibilityRole="header">Opening hours</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">{item.openingHours ?? 'Verified opening hours are unavailable.'}</ThemedText>
          </View>
          <View style={styles.cities}>
            <PillButton label="Save to board" onPress={() => setPickerOpen(true)} />
            <PillButton variant="ghost" label="Open directions" onPress={() => void openLink(item.navigationUrl)} />
          </View>
          <PlacePlanning id={id} initialDate={date} />
          {primaryPhoto ? (
            <View style={styles.credits}>
              <ThemedText type="small" themeColor="textSecondary">{primaryPhoto.attribution}</ThemedText>
              <View style={styles.cities}>
                <PillButton compact label="Photo source" variant="ghost" onPress={() => void openLink(primaryPhoto.sourceUrl)} />
                <PillButton compact label={primaryPhoto.licenseId} variant="ghost" onPress={() => void openLink(primaryPhoto.licenseUrl)} />
              </View>
            </View>
          ) : null}
          {photos.isError ? <PillButton compact label="Retry photo credits" variant="ghost" onPress={() => void photos.refetch()} /> : null}
          {linkFailed ? <ThemedText accessibilityRole="alert" themeColor="danger">Couldn’t open the link.</ThemedText> : null}
        </AnimatedScrollView>
      ) : (
        <View style={styles.list}>
          {place.isPending ? <LoadingSection for="place" /> : <CatalogStatus loading={false} failed={place.isError} retry={() => void place.refetch()} empty="This place is unavailable." />}
        </View>
      )}
      <AddToBoardModal visible={pickerOpen} place={item ? asPlaceResult(item) : null} onClose={() => setPickerOpen(false)} />
    </>
  );
}

function CatalogStatus({ loading, failed, retry, empty }: { loading: boolean; failed: boolean; retry: () => void; empty: string }) {
  if (failed) return <PillButton label="Retry places" variant="ghost" onPress={retry} />;
  if (loading) return <LoadingSection for="places" />;
  return <ThemedText themeColor="textSecondary">{empty}</ThemedText>;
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
  title: { fontSize: 34, lineHeight: 40 },
  credits: { gap: Spacing.two },
});
