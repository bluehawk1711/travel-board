import { Platform } from 'react-native';
import Constants from 'expo-constants';

/**
 * Map provider configuration (`docs/MAP_AND_PLACES_PROVIDERS.md` §3).
 *
 * Two providers ship behind the same screens:
 *   - `google` — the native Google Maps SDK (needs `GOOGLE_MAPS_ANDROID_KEY`).
 *   - `osm`    — OpenStreetMap raster tiles over the native canvas, keyless.
 *
 * The choice comes from `EXPO_PUBLIC_MAP_PROVIDER`, so switching is a build
 * variable, not a code change. Places search has its own switch
 * (`PLACES_PROVIDER` on the API) because you may want Google's place data with
 * OSM tiles, or the reverse.
 */

export type MapProvider = 'google' | 'osm';

const requested = (process.env.EXPO_PUBLIC_MAP_PROVIDER?.trim() || 'google')
  .trim()
  .toLowerCase();

const hasGoogleAndroidKey =
  Constants.expoConfig?.extra?.googleMapsAndroidKeyConfigured === true;

// Google Maps on Android requires a native SDK key. When local .env or CI
// secrets are empty, choose the attributed OSM tile layer instead of mounting
// a Google map that can render blank or crash the Explore route.
export const MAP_PROVIDER: MapProvider =
  requested === 'osm' || (Platform.OS === 'android' && !hasGoogleAndroidKey)
    ? 'osm'
    : 'google';

/** Android's Google-backed MapView must not mount without its SDK key. */
export const canRenderNativeMap =
  Platform.OS !== 'android' || hasGoogleAndroidKey;

/** True when the raster OSM layer should be drawn instead of Google tiles. */
export const usesOsmTiles = MAP_PROVIDER === 'osm';

/** Standard OSM raster tile server (usage policy: light, attributed use). */
export const OSM_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

/** Attribution is required by the ODbL licence — render it on every map. */
export const OSM_ATTRIBUTION = '© OpenStreetMap contributors';

/**
 * `mapType` for the native canvas: Android can render tiles alone, iOS keeps
 * its base map underneath the (opaque) OSM overlay.
 */
export function mapTypeFor(platform: string): 'standard' | 'none' {
  if (!usesOsmTiles) return 'standard';
  return platform === 'android' ? 'none' : 'standard';
}
