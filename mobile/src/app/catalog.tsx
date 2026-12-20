import { LoadingSection } from '@/components/ui/loading-section';
import { EmptySection } from '@/components/ui/empty-section';
import { Ionicons } from '@/components/ui/brand-icons';
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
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
import { api, asPlaceResult, providerSuggestionAsCatalogPlace } from '@/lib/api';
import { useAuthStore } from '@/lib/auth-store';
import { queryKeys } from '@/lib/query-keys';
import { hapticFeedback } from '@/lib/haptics';
import { useHeroStore } from '@/lib/hero-transition';
import { isUuid } from '@/lib/uuid';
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
      ) : place ? <PlaceDetail key={place} id={place} date={date} /> : <CatalogList key={city ?? 'all'} city={city} />}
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

function PlaceDetail({ id, date }: { id: string; date?: string }) {
  const theme = useTheme();
  const router = useRouter();
  const validCatalogId = isUuid(id);
  const heroRef = useRef<View>(null);
  const setHeroDestination = useHeroStore((state) => state.setDestination);
  const returnHero = useHeroStore((state) => state.returnHero);
  const queryClient = useQueryClient();
  const viewerId = useAuthStore((state) => state.user?.id);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [linkFailed, setLinkFailed] = useState(false);
  const savedIds = useQuery({
    queryKey: queryKeys.savedPlaceIds(),
    queryFn: ({ signal }) => api.getSavedPlaceIds(signal),
    enabled: Boolean(viewerId && validCatalogId),
  });
  const saved = savedIds.data?.placeIds.includes(id) ?? false;
  const toggleSaved = useMutation({
    mutationFn: () =>
      saved ? api.removeSavedPlace(id) : api.savePlace(id),
    onSuccess: () => {
      hapticFeedback('success');
      void queryClient.invalidateQueries({ queryKey: queryKeys.savedPlaceIds() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.savedPlaces() });
    },
  });
  const savePlace = () => {
    if (!viewerId) {
      router.push('/(auth)/sign-in');
      return;
    }
    toggleSaved.mutate();
  };
  const place = useQuery({ queryKey: ['catalog', 'place', id], queryFn: ({ signal }) => api.getCatalogPlace(id, signal), enabled: validCatalogId });
  const photos = useQuery({ queryKey: ['catalog', 'photos', id], queryFn: ({ signal }) => api.getCatalogPhotos(id, signal), enabled: validCatalogId });
  const item = place.data;
  const primaryPhoto = photos.data?.find((photo) => photo.primary);
  const measureHero = useCallback(() => {
    if (!item?.primaryImageUrl) return;
    heroRef.current?.measureInWindow((x, y, width) => {
      if (width > 0) {
        setHeroDestination(`place:${id}`, { x, y, width, height: 230, borderRadius: 0 });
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
  const openLink = async (url: string) => {
    setLinkFailed(false);
    if (!url.startsWith('https://')) { setLinkFailed(true); return; }
    await Linking.openURL(url).catch(() => setLinkFailed(true));
  };

  return (
    <>
      <ScreenHeader title={item?.city.name ?? 'Place'} divider onBack={leaveDetail} />
      {item ? (
        <View ref={heroRef} style={styles.heroWrap} onLayout={measureHero}>
        <AnimatedScrollView
          headerImage={item.primaryImageUrl ? { uri: item.primaryImageUrl } : undefined}
          headerMaxHeight={item.primaryImageUrl ? 230 : 1}
          contentContainerStyle={styles.list}
        >
          <View style={styles.placeHeading}>
            <ThemedText type="title" accessibilityRole="header" style={styles.title}>{item.name}</ThemedText>
            <View style={styles.locationLine}>
              <Ionicons name="location-outline" size={17} color={theme.textSecondary} />
              <ThemedText type="smallBold" themeColor="textSecondary">{item.formattedAddress ?? `${item.city.name}, ${item.category.name}`}</ThemedText>
            </View>
            <View style={styles.tagRow}>
              <View style={[styles.categoryTag, { backgroundColor: theme.primaryContainer }]}>
                <ThemedText type="smallBold">{item.category.name}</ThemedText>
              </View>
              {item.city.name ? <View style={[styles.categoryTag, { backgroundColor: theme.backgroundElement }]}><ThemedText type="small">{item.city.name}</ThemedText></View> : null}
              {item.tags?.slice(0, 3).map((tag) => <View key={tag} style={[styles.categoryTag, { backgroundColor: theme.backgroundElement }]}><ThemedText type="small">{tag}</ThemedText></View>)}
            </View>
          </View>
          <View style={styles.actionRow}>
            <View style={styles.actionGrow}>
              <PillButton label="Add to Board" onPress={() => setPickerOpen(true)} />
            </View>
            <View style={styles.actionGrow}>
              <PillButton
                variant="secondary"
                label="Share Experience"
                onPress={() => router.push(`/experience/new?placeId=${encodeURIComponent(id)}` as Href)}
              />
            </View>
          </View>
          {item.description || item.shortDescription ? (
            <View style={[styles.detailCard, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
              <ThemedText type="smallBold">About this place</ThemedText>
              <ThemedText themeColor="textSecondary">{item.description ?? item.shortDescription}</ThemedText>
            </View>
          ) : null}
          <View style={[styles.detailCard, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}>
            <View style={styles.detailTitle}>
              <View style={[styles.detailIcon, { backgroundColor: theme.primaryContainer }]}><Ionicons name="time-outline" size={19} color={theme.primary} /></View>
              <ThemedText type="smallBold" accessibilityRole="header">Opening hours</ThemedText>
            </View>
            <ThemedText type="small" themeColor="textSecondary">{item.openingHours ?? 'Verified opening hours are unavailable.'}</ThemedText>
          </View>
          <View style={styles.actionRow}>
            <View style={styles.actionGrow}><PillButton variant="secondary" label={saved ? 'Saved place' : 'Save place'} loading={toggleSaved.isPending} onPress={savePlace} /></View>
            <View style={styles.actionGrow}><PillButton variant="secondary" label="Directions" onPress={() => void openLink(item.navigationUrl)} /></View>
          </View>
          {toggleSaved.isError ? <ThemedText accessibilityRole="alert" themeColor="danger">Couldn’t update saved places. Try again.</ThemedText> : null}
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
        </View>
      ) : (
        <View style={styles.list}>
          {!validCatalogId ? <CatalogStatus loading={false} failed={false} retry={() => undefined} empty="This place link is invalid." /> : place.isPending ? <LoadingSection for="place" /> : <CatalogStatus loading={false} failed={place.isError} retry={() => void place.refetch()} empty="This place is unavailable." />}
        </View>
      )}
      <AddToBoardModal visible={pickerOpen} place={item ? asPlaceResult(item) : null} onClose={() => setPickerOpen(false)} />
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
  heroWrap: { flex: 1 },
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
  detailTitle: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  detailIcon: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: Radius.md },
  actionRow: { flexDirection: 'row', gap: Spacing.two },
  actionGrow: { flex: 1 },
  credits: { gap: Spacing.two },
});
