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

const requested = (process.env.EXPO_PUBLIC_MAP_PROVIDER ?? 'google')
  .trim()
  .toLowerCase();

export const MAP_PROVIDER: MapProvider = requested === 'osm' ? 'osm' : 'google';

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
