export interface MapRegion {
  latitude: number;
  longitude: number;
  latitudeDelta: number;
  longitudeDelta: number;
}

export const DEFAULT_MAP_REGION: MapRegion = {
  latitude: 26.9239,
  longitude: 75.8267,
  latitudeDelta: 0.12,
  longitudeDelta: 0.12,
};
