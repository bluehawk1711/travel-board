import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import { create } from 'zustand';

const STORAGE_KEY = 'device.location.v1';

export interface DeviceLocation {
  latitude: number;
  longitude: number;
  city: string | null;
}

interface DeviceLocationState {
  location: DeviceLocation | null;
  hydrated: boolean;
  hydrate: () => Promise<void>;
  request: () => Promise<DeviceLocation | null>;
}

function parseLocation(value: unknown): DeviceLocation | null {
  if (!value || typeof value !== 'object') return null;
  const candidate = value as {
    latitude?: unknown;
    longitude?: unknown;
    city?: unknown;
  };
  if (
    typeof candidate.latitude !== 'number' ||
    !Number.isFinite(candidate.latitude) ||
    candidate.latitude < -90 ||
    candidate.latitude > 90
  ) {
    return null;
  }
  if (
    typeof candidate.longitude !== 'number' ||
    !Number.isFinite(candidate.longitude) ||
    candidate.longitude < -180 ||
    candidate.longitude > 180
  ) {
    return null;
  }
  return {
    latitude: candidate.latitude,
    longitude: candidate.longitude,
    city:
      typeof candidate.city === 'string' && candidate.city.trim()
        ? candidate.city.trim()
        : null,
  };
}

async function persistLocation(location: DeviceLocation) {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(location));
  } catch {
    // Location remains usable for this session if storage is unavailable.
  }
}

/** Device coordinates shared by the pre-login prompt and discovery screens. */
export const useDeviceLocationStore = create<DeviceLocationState>((set) => ({
  location: null,
  hydrated: false,

  hydrate: async () => {
    try {
      const stored = await AsyncStorage.getItem(STORAGE_KEY);
      set({
        location: parseLocation(stored ? JSON.parse(stored) : null),
        hydrated: true,
      });
    } catch {
      set({ hydrated: true });
    }
  },

  request: async () => {
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== 'granted') return null;
      const position =
        (await Location.getLastKnownPositionAsync({})) ??
        (await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        }));
      let city: string | null = null;
      try {
        const places = await Location.reverseGeocodeAsync({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        });
        const place = places[0];
        city = place?.city ?? place?.subregion ?? place?.region ?? null;
      } catch {
        // Reverse geocoding is optional — coordinates still drive nearby places.
      }
      const next: DeviceLocation = {
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
        city,
      };
      set({ location: next });
      await persistLocation(next);
      return next;
    } catch {
      return null;
    }
  },
}));
