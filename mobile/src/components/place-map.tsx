import Constants from 'expo-constants';
import { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import MapView, { Marker, Polyline, PROVIDER_GOOGLE, type Region } from 'react-native-maps';

import { MapFallback } from '@/components/map-fallback';
import { Ionicons } from '@/components/ui/brand-icons';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useResolvedScheme, useTheme } from '@/hooks/use-theme';
import { DEFAULT_MAP_REGION, type MapRegion } from '@/lib/map-config';

export interface MapPlace {
  placeId: string;
  name: string;
  lat: number;
  lng: number;
  rating: number | null;
  description?: string | null;
  sequence?: number;
}

export interface PlaceMapProps {
  places: MapPlace[];
  selectedId: string | null;
  region: MapRegion | null;
  fitPlaces?: boolean;
  driveLine?: [number, number][];
  schematic?: boolean;
  fitToken?: number;
  /** Extra bottom padding so pins stay above an overlapping panel. */
  fitBottomInset?: number;
  /** `teardrop` gives ordered stops the orange map-pin treatment. */
  appearance?: 'default' | 'teardrop';
  onSelect: (placeId: string) => void;
  onRegionChangeComplete?: (region: MapRegion) => void;
}

function toRegion(region: MapRegion): Region {
  return {
    latitude: region.latitude,
    longitude: region.longitude,
    latitudeDelta: Math.max(region.latitudeDelta, 0.001),
    longitudeDelta: Math.max(region.longitudeDelta, 0.001),
  };
}

export function PlaceMap({ places, selectedId, region, fitPlaces, driveLine, schematic, fitToken, fitBottomInset, appearance = 'default', onSelect, onRegionChangeComplete }: PlaceMapProps) {
  const theme = useTheme();
  const scheme = useResolvedScheme();
  const map = useRef<MapView>(null);
  const [ready, setReady] = useState(false);
  const lastUserRegion = useRef<MapRegion | null>(null);
  const target = region ?? DEFAULT_MAP_REGION;
  // `extra.googleMapsApiKey` is injected by app.config.js at build time; the
  // EXPO_PUBLIC_* alias covers bundles where only the public var is set.
  const mapsKey =
    (Constants.expoConfig?.extra as { googleMapsApiKey?: string } | undefined)?.googleMapsApiKey ||
    process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY?.trim();
  const mapsUnavailable = Platform.OS === 'android' && !mapsKey;

  useEffect(() => {
    if (!ready || mapsUnavailable || (region && lastUserRegion.current === region)) return;
    const selected = fitPlaces ? places.find((place) => place.placeId === selectedId) : undefined;
    if (selected) {
      map.current?.animateToRegion(
        toRegion({ latitude: selected.lat, longitude: selected.lng, latitudeDelta: 0.06, longitudeDelta: 0.06 }),
        350,
      );
      return;
    }
    if (fitPlaces && places.length > 1) {
      map.current?.fitToCoordinates(
        places.map((place) => ({ latitude: place.lat, longitude: place.lng })),
        { edgePadding: { top: 110, bottom: fitBottomInset ?? 150, left: 45, right: 45 }, animated: true },
      );
      return;
    }
    map.current?.animateToRegion(toRegion(target), 350);
  }, [ready, mapsUnavailable, target, fitPlaces, region, places, selectedId, fitToken, fitBottomInset]);

  if (mapsUnavailable) {
    return (
      <MapFallback
        items={places.map((place) => ({ id: place.placeId, title: place.name, subtitle: place.description ?? null }))}
        selectedId={selectedId}
        onSelect={onSelect}
      />
    );
  }

  const line = driveLine?.map(([lng, lat]) => ({ latitude: lat, longitude: lng }));

  return (
    <MapView
      ref={map}
      style={styles.fill}
      provider={Platform.OS === 'android' ? PROVIDER_GOOGLE : undefined}
      initialRegion={toRegion(target)}
      onMapReady={() => setReady(true)}
      onRegionChangeComplete={(next, details) => {
        if (details?.isGesture === false || !onRegionChangeComplete) return;
        lastUserRegion.current = next;
        onRegionChangeComplete(next);
      }}
      pitchEnabled={false}
      rotateEnabled={false}
      showsCompass={false}
      showsMyLocationButton={false}
      toolbarEnabled={false}
    >
      {line && line.length > 1 ? (
        <>
          {!schematic ? (
            <Polyline coordinates={line} strokeColor={scheme === 'dark' ? '#111B24' : '#FFFFFF'} strokeWidth={8} />
          ) : null}
          <Polyline
            coordinates={line}
            strokeColor={scheme === 'dark' ? '#82C8F4' : '#27739F'}
            strokeWidth={5}
            lineDashPattern={schematic ? [8, 8] : undefined}
          />
        </>
      ) : null}
      {places.map((place) => {
        const selected = place.placeId === selectedId;
        const pinColor = selected
          ? scheme === 'dark' ? '#F08A5D' : '#D94E0B'
          : scheme === 'dark' ? theme.accent : '#F26A1D';
        const pinText = scheme === 'dark' ? '#141414' : '#FFFFFF';
        return (
          <Marker
            key={place.placeId}
            coordinate={{ latitude: place.lat, longitude: place.lng }}
            anchor={{ x: 0.5, y: 1 }}
            tracksViewChanges={selected}
            onPress={() => onSelect(place.placeId)}
          >
            {appearance === 'teardrop' ? (
              <View accessibilityLabel={place.name} style={styles.teardropWrap}>
                <View
                  style={[
                    styles.teardrop,
                    { backgroundColor: pinColor, borderColor: '#FFFFFF' },
                    selected && styles.teardropSelected,
                  ]}
                >
                  {place.sequence ? (
                    <ThemedText style={[styles.teardropText, { color: pinText }]}>
                      {place.sequence}
                    </ThemedText>
                  ) : (
                    <Ionicons name="location" size={15} color={pinText} />
                  )}
                </View>
                <View style={[styles.teardropTail, { borderTopColor: pinColor }]} />
              </View>
            ) : (
              <View
                accessibilityLabel={place.name}
                style={[styles.pin, { backgroundColor: selected ? theme.primary : theme.surfaceCard, borderColor: theme.borderSubtle }]}
              >
                {place.sequence ? <ThemedText type="smallBold" themeColor={selected ? 'onPrimary' : 'text'}>{place.sequence}</ThemedText>
                  : <Ionicons name="location-outline" size={17} color={selected ? theme.onPrimary : theme.text} />}
                {place.rating != null ? (
                  <ThemedText type="smallBold" themeColor={selected ? 'onPrimary' : 'text'}>{place.rating.toFixed(1)}</ThemedText>
                ) : null}
              </View>
            )}
          </Marker>
        );
      })}
    </MapView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  pin: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.one,
    borderRadius: Radius.full,
    borderWidth: 1,
  },
  teardropWrap: { alignItems: 'center', width: 38 },
  teardrop: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
    shadowColor: '#000000',
    shadowOpacity: 0.22,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
  },
  teardropSelected: { transform: [{ scale: 1.12 }] },
  teardropText: { fontSize: 13, lineHeight: 16, fontWeight: '800' },
  teardropTail: {
    width: 0,
    height: 0,
    borderLeftWidth: 6,
    borderRightWidth: 6,
    borderTopWidth: 9,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    marginTop: -2,
  },
});
