import { Camera, GeoJSONSource, Layer, Map, Marker, type CameraRef } from '@maplibre/maplibre-react-native';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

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
  onSelect: (placeId: string) => void;
  onRegionChangeComplete?: (region: MapRegion) => void;
}

export function PlaceMap({ places, selectedId, region, fitPlaces, driveLine, schematic, fitToken, onSelect, onRegionChangeComplete }: PlaceMapProps) {
  const theme = useTheme();
  const scheme = useResolvedScheme();
  const camera = useRef<CameraRef>(null);
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const lastUserRegion = useRef<MapRegion | null>(null);
  const target = region ?? DEFAULT_MAP_REGION;

  useEffect(() => {
    if (!ready || (region && lastUserRegion.current === region)) return;
    const selected = fitPlaces ? places.find((place) => place.placeId === selectedId) : undefined;
    if (selected) {
      camera.current?.easeTo({ center: [selected.lng, selected.lat], zoom: 13, duration: 350 });
      return;
    }
    if (fitPlaces && places.length > 1) {
      const longitude = places.map((place) => place.lng);
      const latitude = places.map((place) => place.lat);
      camera.current?.fitBounds(
        [Math.min(...longitude), Math.min(...latitude), Math.max(...longitude), Math.max(...latitude)],
        { padding: { top: 110, bottom: 150, left: 45, right: 45 }, duration: 350 },
      );
      return;
    }
    camera.current?.easeTo({
      center: [target.longitude, target.latitude],
      zoom: Math.max(1, Math.min(17, Math.log2(360 / Math.max(target.longitudeDelta, 0.001)) - 0.5)),
      duration: 350,
    });
  }, [ready, target, fitPlaces, region, places, selectedId, fitToken]);

  if (failed) {
    return (
      <MapFallback
        items={places.map((place) => ({ id: place.placeId, title: place.name, subtitle: place.description ?? null }))}
        selectedId={selectedId}
        onSelect={onSelect}
      />
    );
  }

  return (
    <Map
      style={styles.fill}
      androidView="texture"
      mapStyle={`https://tiles.openfreemap.org/styles/${scheme === 'dark' ? 'dark' : 'liberty'}`}
      attribution
      attributionPosition={{ top: 120, right: 12 }}
      logo={false}
      onDidFinishLoadingMap={() => setReady(true)}
      onDidFailLoadingMap={() => setFailed(true)}
      onRegionDidChange={({ nativeEvent }) => {
        if (!nativeEvent.userInteraction || !onRegionChangeComplete) return;
        const [west, south, east, north] = nativeEvent.bounds;
        const next = {
          latitude: nativeEvent.center[1],
          longitude: nativeEvent.center[0],
          latitudeDelta: Math.abs(north - south),
          longitudeDelta: Math.abs(east - west),
        };
        lastUserRegion.current = next;
        onRegionChangeComplete(next);
      }}
    >
      <Camera ref={camera} initialViewState={{ center: [target.longitude, target.latitude], zoom: 11 }} />
      {driveLine ? (
        <GeoJSONSource id="board-drive" data={{ type: 'Feature', geometry: { type: 'LineString', coordinates: driveLine }, properties: {} }}>
          {!schematic && <Layer id="board-drive-edge" type="line" paint={{ 'line-width': 8, 'line-color': scheme === 'dark' ? '#111B24' : '#FFFFFF' }} layout={{ 'line-cap': 'round', 'line-join': 'round' }} />}
          <Layer id="board-drive-line" type="line" paint={{ 'line-width': 5, 'line-color': scheme === 'dark' ? '#82C8F4' : '#27739F', ...(schematic ? { 'line-dasharray': [2, 2] } : {}) }} layout={{ 'line-cap': 'round', 'line-join': 'round' }} />
        </GeoJSONSource>
      ) : null}
      {places.map((place) => {
        const selected = place.placeId === selectedId;
        return (
          <Marker key={place.placeId} lngLat={[place.lng, place.lat]} anchor="bottom" onPress={() => onSelect(place.placeId)}>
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
          </Marker>
        );
      })}
    </Map>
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
});
