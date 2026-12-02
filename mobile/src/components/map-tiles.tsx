import { Platform, StyleSheet, View } from 'react-native';
import { UrlTile } from 'react-native-maps';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import {
  OSM_ATTRIBUTION,
  OSM_TILE_URL,
  mapTypeFor,
  usesOsmTiles,
} from '@/lib/map-config';

/**
 * OpenStreetMap raster layer. Rendered as a child of `MapView`; a no-op when
 * the Google provider is selected, so screens can include it unconditionally.
 */
export function MapTiles() {
  if (!usesOsmTiles) return null;
  return (
    <UrlTile
      urlTemplate={OSM_TILE_URL}
      maximumZ={19}
      flipY={false}
      // Raster tiles are opaque; keep the native canvas from fighting them.
      tileSize={256}
    />
  );
}

/** `mapType` to pass to `MapView` for the active provider. */
export const mapType = mapTypeFor(Platform.OS);

/** Required ODbL attribution — render over the map, above the safe area. */
export function MapAttribution() {
  const theme = useTheme();
  if (!usesOsmTiles) return null;
  return (
    <View pointerEvents="none" style={styles.wrap}>
      <View
        style={[
          styles.chip,
          { backgroundColor: theme.surfaceCard, borderColor: theme.borderSubtle },
        ]}
      >
        <ThemedText style={[styles.text, { color: theme.textSecondary }]}>
          {OSM_ATTRIBUTION}
        </ThemedText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    right: Spacing.two,
    bottom: Spacing.two,
  },
  chip: {
    paddingHorizontal: Spacing.two,
    paddingVertical: 2,
    borderRadius: Radius.full,
    borderWidth: StyleSheet.hairlineWidth,
  },
  text: { fontSize: 9, fontWeight: '600' },
});
