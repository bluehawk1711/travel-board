import { LoadingSection } from '@/components/ui/loading-section';
import { Ionicons } from '@/components/ui/brand-icons';
import { useQuery } from '@tanstack/react-query';
import * as Location from 'expo-location';
import { useRouter } from 'expo-router';
import { DEFAULT_MAP_REGION, type MapRegion as Region } from '@/lib/map-config';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Image } from 'expo-image';

import { DiscoverySearchField } from '@/components/discovery/discovery-search-field';
import { AddToBoardModal } from '@/components/board/add-place-to-board';
import { PlaceMap, type MapPlace } from '@/components/place-map';
import { ThemedText } from '@/components/themed-text';
import { AppSheet } from '@/components/ui/app-sheet';
import { Chip } from '@/components/ui/pill-button';
import { BottomTabInset, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api, placePhotoUrl } from '@/lib/api';
import { track } from '@/lib/analytics';
import { useApiUrl } from '@/lib/api-url-store';
import type { PlaceResult } from '@/lib/types';
import { queryKeys } from '@/lib/query-keys';

/** Query text per category chip — the backend proxies Google Text Search. */
const CATEGORY_Q = {
  all: 'tourist attractions',
  food: 'restaurants',
  stays: 'hotels',
} as const;
type Category = keyof typeof CATEGORY_Q;

/** Used until the device fix resolves (or permission is denied). */
const DEFAULT_REGION = DEFAULT_MAP_REGION;

const SEARCH_RADIUS_M = 20_000;

function mapsUrl(lat: number, lng: number): string {
  return Platform.select({
    ios: `http://maps.apple.com/?daddr=${lat},${lng}`,
    default: `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`,
  }) as string;
}

function compact(n: number): string {
  if (n < 1000) return String(n);
  const k = n / 1000;
  return `${k >= 10 ? Math.round(k) : Math.round(k * 10) / 10}k`;
}

/** Category icon/label derived from the place's Google types. */
function placeKind(p: PlaceResult): {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
} {
  const t = p.types;
  if (t.some((x) => x.includes('restaurant') || x.includes('cafe') || x.includes('bar'))) {
    return { icon: 'restaurant-outline', label: 'Food & Drink' };
  }
  if (t.some((x) => x.includes('lodging') || x.includes('hotel'))) {
    return { icon: 'bed-outline', label: 'Stay' };
  }
  if (
    t.some((x) => x.includes('museum') || x.includes('park') || x.includes('landmark') || x.includes('attraction'))
  ) {
    return { icon: 'map-outline', label: 'Attraction' };
  }
  return { icon: 'location-outline', label: 'Place' };
}

// ── Explore screen ───────────────────────────────────────────────────────────

export default function ExploreScreen() {
  const theme = useTheme();
  const router = useRouter();
  // Re-render photo URLs when the runtime API URL override changes.
  useApiUrl();

  // Search / category
  const [input, setInput] = useState('');
  const [committedQuery, setCommittedQuery] = useState('');
  const [category, setCategory] = useState<Category>('all');
  const q = committedQuery.trim() || CATEGORY_Q[category];

  // Map region — starts null until the first location fix (or default).
  const [region, setRegion] = useState<Region | null>(null);
  const [userRegion, setUserRegion] = useState<Region | null>(null);
  const [locality, setLocality] = useState<string | null>(null);

  // Selection + sheet
  const [pinnedId, setPinnedId] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);

  // Foreground location → region; falls back to the default region.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status === 'granted') {
          const pos =
            (await Location.getLastKnownPositionAsync({})) ??
            (await Location.getCurrentPositionAsync({}));
          if (cancelled) return;
          const fix: Region = {
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            latitudeDelta: 0.1,
            longitudeDelta: 0.1,
          };
          setUserRegion(fix);
          setRegion((r) => r ?? fix);
          return;
        }
      } catch {
        // Permission/position unavailable — fall through to the default.
      }
      if (!cancelled) setRegion((r) => r ?? DEFAULT_REGION);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Reverse-geocode the visible region for the map hint pill.
  useEffect(() => {
    if (!region) return;
    let cancelled = false;
    (async () => {
      try {
        const [place] = await Location.reverseGeocodeAsync({
          latitude: region.latitude,
          longitude: region.longitude,
        });
        if (!cancelled) {
          setLocality(place?.city ?? place?.subregion ?? place?.region ?? null);
        }
      } catch {
        // Best effort — the pill just omits the locality.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [region]);

  const regionKey = region
    ? `${region.latitude.toFixed(2)},${region.longitude.toFixed(2)}`
    : 'none';

  // Places search — keyed by query + rounded region so map nudges inside the
  // same area reuse the cache (every miss bills Google Places).
  const placesQuery = useQuery({
    queryKey: queryKeys.placeSearch(q, regionKey),
    queryFn: () => api.searchPlaces(q, region?.latitude, region?.longitude, SEARCH_RADIUS_M),
    enabled: Boolean(region),
    staleTime: 5 * 60_000,
  });

  const results = useMemo(
    () => (placesQuery.data ?? []).filter((p) => p.location != null),
    [placesQuery.data],
  );
  const ranked = useMemo(
    () => [...results].sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0)),
    [results],
  );
  const mapPlaces: MapPlace[] = useMemo(
    () =>
      results.map((p) => ({
        placeId: p.placeId,
        name: p.name,
        lat: p.location!.lat,
        lng: p.location!.lng,
        rating: p.rating,
      })),
    [results],
  );

  // Selection is derived during render: the user's pinned place wins while it
  // is still in the results, otherwise fall back to the top-rated one.
  const selectedId =
    (pinnedId && results.some((p) => p.placeId === pinnedId)
      ? pinnedId
      : ranked[0]?.placeId) ?? null;
  const selected = results.find((p) => p.placeId === selectedId) ?? null;
  const nearby = ranked.filter((p) => p.placeId !== selectedId);

  const [sheetOpen, setSheetOpen] = useState(false);

  const submitSearch = () => {
    Keyboard.dismiss();
    const query = input.trim();
    setCommittedQuery(query);
    if (query) track('clickSearchPlaces', { source: 'explore', query });
  };

  const clearSearch = () => {
    setInput('');
    setCommittedQuery('');
  };

  const handleLocate = () => {
    if (userRegion) {
      setRegion(userRegion);
    }
  };

  const handleShare = async () => {
    if (!selected) return;
    try {
      await Share.share({
        message: `${selected.name}${selected.formattedAddress ? ` — ${selected.formattedAddress}` : ''} (via Outscout)`,
      });
    } catch {
      // silent
    }
  };

  const kind = selected ? placeKind(selected) : null;
  const isLoading = !region || (placesQuery.isFetching && results.length === 0);

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      {/* Full-screen map */}
      <View style={styles.mapWrap}>
        <PlaceMap
          places={mapPlaces}
          selectedId={selectedId}
          region={region}
          onSelect={(id) => { setPinnedId(id); if (id) setSheetOpen(true); }}
          onRegionChangeComplete={(next) => setRegion(next)}
        />
      </View>

      {/* Floating search + category chips */}
      <SafeAreaView
        style={styles.topOverlay}
        edges={['top', 'left', 'right']}
        pointerEvents="box-none"
      >
        <View style={styles.searchRow}>
          <View style={styles.searchField}>
            <DiscoverySearchField value={input} onChangeText={(value) => value ? setInput(value) : clearSearch()} onSubmitEditing={submitSearch} placeholder="Search nearby places" surfaceColor={theme.surfaceCard} />
          </View>
          <Pressable
            onPress={handleLocate}
            style={({ pressed }) => [
              styles.locateBtn,
              { backgroundColor: `${theme.background}F2`, borderColor: theme.borderSubtle },
              pressed && { opacity: 0.7 },
            ]}
            accessibilityLabel="Center on my location"
          >
            <Ionicons name="locate" size={18} color={theme.primary} />
          </Pressable>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipRow}
        >
          <View style={[styles.chipShell, { backgroundColor: theme.background, borderColor: theme.borderSubtle }]}>
            <Chip label="Destinations" active={false} onPress={() => router.push('/catalog')} />
          </View>
          {([
            { key: 'all' as const, label: 'All Places' },
            { key: 'food' as const, label: 'Food & Drink' },
            { key: 'stays' as const, label: 'Stays' },
          ]).map((c) => (
            <View
              key={c.key}
              style={[
                styles.chipShell,
                {
                  backgroundColor: `${theme.background}F2`,
                  borderColor: category === c.key && !committedQuery ? theme.primary : theme.borderSubtle,
                },
              ]}
            >
              <Chip
                label={c.label}
                active={category === c.key && !committedQuery}
                onPress={() => {
                  setCommittedQuery('');
                  setInput('');
                  setCategory(c.key);
                }}
              />
            </View>
          ))}
          {placesQuery.isFetching ? (
            <View style={[styles.chipSpinner, { backgroundColor: `${theme.background}F2` }]}>
              <ActivityIndicator size="small" color={theme.textSecondary} />
            </View>
          ) : null}
        </ScrollView>
      </SafeAreaView>

      {/* Map hint pill */}
      {results.length > 0 ? (
        <View
          style={[
            styles.hintPill,
            {
              backgroundColor: `${theme.background}F2`,
              borderColor: theme.borderSubtle,
              bottom: BottomTabInset + Spacing.six * 2,
            },
          ]}
          pointerEvents="none"
        >
          <Ionicons name="flame" size={12} color={theme.primary} />
          <ThemedText type="smallBold" style={{ fontSize: 11 }}>
            {locality ? `${locality} · Popular Right Now` : 'Popular Right Now'}
          </ThemedText>
        </View>
      ) : null}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={selected ? `View ${selected.name}` : 'Explore places'}
        onPress={() => setSheetOpen(true)}
        style={[styles.mapPreview, { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle }]}
      >
        <Ionicons name="location-outline" size={22} color={theme.text} />
        <ThemedText type="smallBold" numberOfLines={1} style={styles.previewTitle}>{selected?.name ?? 'Explore places'}</ThemedText>
        <Ionicons name="chevron-up" size={19} color={theme.text} />
      </Pressable>

      {!pickerOpen ? <AppSheet visible={sheetOpen} title={selected?.name ?? 'Explore places'} onClose={() => setSheetOpen(false)}>
      {/* Loading / error / empty states */}
      {isLoading ? (
        <View style={styles.stateBlock}>
          <LoadingSection for="places" />
        </View>
      ) : placesQuery.isError && results.length === 0 ? (
        <View style={styles.stateBlock}>
          <Ionicons name="cloud-offline-outline" size={26} color={theme.textSecondary} />
          <ThemedText type="small" themeColor="textSecondary" style={{ textAlign: 'center' }}>
            Couldn&apos;t load places. Check that the API is running.
          </ThemedText>
          <Pressable
            onPress={() => void placesQuery.refetch()}
            style={[styles.retryBtn, { backgroundColor: theme.primary }]}
          >
            <ThemedText type="smallBold" style={{ color: theme.onPrimary }}>
              Retry
            </ThemedText>
          </Pressable>
        </View>
      ) : !selected ? (
        <View style={styles.stateBlock}>
          <Ionicons name="map-outline" size={26} color={theme.textSecondary} />
          <ThemedText type="small" themeColor="textSecondary" style={{ textAlign: 'center' }}>
            {results.length === 0
              ? `No places match “${q}” here — move the map or try another search.`
              : 'Tap a pin to see details.'}
          </ThemedText>
        </View>
      ) : (
        <>
          {/* Rating row */}
          <View style={styles.ratingRow}>
            <Ionicons name="star" size={14} color={theme.golden} />
            <ThemedText type="smallBold">
              {selected.rating != null ? selected.rating.toFixed(1) : 'New'}
            </ThemedText>
            {selected.userRatingCount != null ? (
              <ThemedText type="small" themeColor="textSecondary" style={{ fontSize: 12 }}>
                ({compact(selected.userRatingCount)} reviews)
              </ThemedText>
            ) : null}
            {locality ? (
              <>
                <ThemedText type="small" themeColor="textSecondary" style={{ fontSize: 12 }}>
                  ·
                </ThemedText>
                <ThemedText type="small" themeColor="textSecondary" style={{ fontSize: 12 }}>
                  {locality}
                </ThemedText>
              </>
            ) : null}
          </View>

          <View style={styles.addressRow}>
            {kind ? (
              <Ionicons name={kind.icon} size={14} color={theme.textSecondary} />
            ) : null}
            <ThemedText type="small" themeColor="textSecondary" style={styles.addressText} numberOfLines={2}>
              {kind ? `${kind.label} · ` : ''}
              {selected.formattedAddress ?? 'Address unavailable'}
            </ThemedText>
          </View>
          {selected.attribution?.length ? (
            <ThemedText type="small" themeColor="textSecondary">Source: {selected.attribution.join(', ')}</ThemedText>
          ) : null}

          {(selected.catalogPlace?.primaryImageUrl || selected.photoName) ? (
            <View style={[styles.photoWrap, { backgroundColor: theme.backgroundElement }]}>
              <PlacePhoto
                key={selected.placeId}
                url={selected.catalogPlace?.primaryImageUrl ?? placePhotoUrl(selected.photoName!)}
              />
            </View>
          ) : null}

          {/* Actions */}
          <View style={styles.actionRow}>
            <Pressable accessibilityRole="button" accessibilityLabel="Share place" onPress={() => void handleShare()} style={[styles.secondaryAction, { backgroundColor: theme.backgroundElement, borderColor: theme.borderSubtle }]}>
              <Ionicons name="share-outline" size={18} color={theme.text} />
            </Pressable>
            <Pressable
              onPress={() => { setSheetOpen(false); setPickerOpen(true); }}
              style={({ pressed }) => [
                styles.primaryAction,
                { backgroundColor: theme.primary },
                pressed && { opacity: 0.85 },
              ]}
            >
              <Ionicons name="add-circle-outline" size={17} color={theme.onPrimary} />
              <ThemedText type="smallBold" style={{ color: theme.onPrimary }}>
                Add to board
              </ThemedText>
            </Pressable>
            {selected.location ? (
              <Pressable
                onPress={() =>
                  void Linking.openURL(mapsUrl(selected.location!.lat, selected.location!.lng))
                }
                style={({ pressed }) => [
                  styles.secondaryAction,
                  { backgroundColor: theme.backgroundElement, borderColor: theme.borderSubtle },
                  pressed && { opacity: 0.85 },
                ]}
              >
                <Ionicons name="navigate-outline" size={16} color={theme.text} />
                <ThemedText type="smallBold">Directions</ThemedText>
              </Pressable>
            ) : null}
          </View>

          {/* Popular nearby */}
          {nearby.length > 0 ? (
            <View style={styles.nearbyBlock}>
              <View style={styles.nearbyHead}>
                <View style={[styles.nearbyIcon, { backgroundColor: theme.primaryContainer }]}>
                  <Ionicons name="sparkles-outline" size={12} color={theme.primaryDark} />
                </View>
                <ThemedText type="smallBold" style={{ fontSize: 12 }}>
                  Popular nearby
                </ThemedText>
                <ThemedText type="small" themeColor="textSecondary" style={{ fontSize: 11 }}>
                  {nearby.length} places
                </ThemedText>
              </View>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.nearbyRow}
              >
                {nearby.map((p) => {
                  const k = placeKind(p);
                  return (
                    <Pressable
                      key={p.placeId}
                      onPress={() => setPinnedId(p.placeId)}
                      style={({ pressed }) => [
                        styles.nearbyCard,
                        {
                          backgroundColor: pressed ? theme.backgroundElement : theme.background,
                          borderColor: theme.borderSubtle,
                        },
                      ]}
                    >
                      <View style={[styles.nearbyThumb, { backgroundColor: theme.backgroundElement }]}>
                        <Ionicons name={k.icon} size={16} color={theme.primary} />
                      </View>
                      <ThemedText type="smallBold" numberOfLines={2} style={{ width: 120 }}>
                        {p.name}
                      </ThemedText>
                      <View style={styles.nearbyMeta}>
                        {p.rating != null ? (
                          <Ionicons name="star" size={11} color={theme.golden} />
                        ) : null}
                        <ThemedText type="small" themeColor="textSecondary" style={{ fontSize: 11 }}>
                          {p.rating != null ? p.rating.toFixed(1) : k.label}
                        </ThemedText>
                      </View>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
          ) : null}
        </>
      )}
      </AppSheet> : null}

      {pickerOpen ? <AddToBoardModal visible place={selected} onClose={() => { setPickerOpen(false); setSheetOpen(true); }} /> : null}
    </View>
  );
}

function PlacePhoto({ url }: { url: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    <Image
      source={{ uri: url }}
      style={styles.photo}
      contentFit="cover"
      transition={200}
      onError={() => setFailed(true)}
    />
  );
}

const styles = StyleSheet.create({
  searchField: { flex: 1 },
  screen: { flex: 1 },
  mapWrap: { ...StyleSheet.absoluteFill },

  topOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: Spacing.three,
    gap: Spacing.two,
  },
  searchRow: { flexDirection: 'row', gap: Spacing.two, alignItems: 'center' },
  searchBar: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderWidth: 1,
    borderRadius: Radius.full,
    paddingHorizontal: Spacing.three,
    height: 46,
  },
  searchInput: { flex: 1, fontSize: 14, padding: 0 },
  locateBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipRow: { gap: Spacing.one, paddingRight: Spacing.four, paddingBottom: Spacing.one },
  chipShell: { borderRadius: Radius.full, borderWidth: 1 },
  chipSpinner: {
    width: 46,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },

  hintPill: {
    position: 'absolute',
    alignSelf: 'center',
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: Spacing.one,
    borderWidth: 1,
    borderRadius: Radius.full,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.one + Spacing.half,
  },

  mapPreview: {
    position: 'absolute', bottom: BottomTabInset + Spacing.two, left: Spacing.three, right: Spacing.three,
    flexDirection: 'row', alignItems: 'center', gap: Spacing.two,
    minHeight: 48, borderWidth: 1, borderRadius: Radius.lg, paddingHorizontal: Spacing.three,
  },
  previewTitle: { flex: 1 },
  stateBlock: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    paddingVertical: Spacing.five,
  },
  retryBtn: {
    borderRadius: Radius.full,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.two,
  },

  ratingRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one, flexWrap: 'wrap' },
  addressRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.one },
  addressText: { flex: 1, lineHeight: 17, fontSize: 12 },

  photoWrap: { borderRadius: Radius.lg, overflow: 'hidden', marginTop: Spacing.one },
  photo: { width: '100%', aspectRatio: 16 / 9 },

  actionRow: { flexDirection: 'row', gap: Spacing.two, marginTop: Spacing.two },
  primaryAction: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.one,
    borderRadius: Radius.full,
    paddingVertical: Spacing.three - 2,
  },
  secondaryAction: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.one,
    borderWidth: 1,
    borderRadius: Radius.full,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.three - 2,
  },

  nearbyBlock: { marginTop: Spacing.three, gap: Spacing.two },
  nearbyHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  nearbyIcon: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nearbyRow: { gap: Spacing.two, paddingRight: Spacing.two },
  nearbyCard: {
    borderWidth: 1,
    borderRadius: Radius.lg,
    padding: Spacing.two,
    gap: Spacing.one,
    alignItems: 'flex-start',
    width: 148,
  },
  nearbyThumb: {
    width: '100%',
    height: 56,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nearbyMeta: { flexDirection: 'row', alignItems: 'center', gap: 3 },

});
