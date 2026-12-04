export type BoardDrive =
  | { status: 'insufficient-stops' | 'too-many-stops' | 'no-route'; stopCount: number }
  | {
      status: 'ready';
      stopCount: number;
      distanceMeters: number;
      durationSeconds: number;
      legs: { fromId: string; toId: string; distanceMeters: number; durationSeconds: number }[];
      coordinates: [longitude: number, latitude: number][];
    };

export const DRIVE_RADII = [2, 5, 10] as const;
export interface DrivePlace {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  shortDescription: string | null;
  formattedAddress: string | null;
  primaryImageUrl: string | null;
  category: { name: string; slug: string };
  distanceMeters: number;
}
export interface DrivePlaces {
  items: DrivePlace[];
  limited: boolean;
}

export function driveDistance(meters: number): string {
  return meters < 1000 ? `${Math.round(meters)} m` : `${(meters / 1000).toFixed(1)} km`;
}

export function driveTime(seconds: number): string {
  if (seconds === 0) return '0 min';
  const minutes = Math.max(1, Math.round(seconds / 60));
  const hours = Math.floor(minutes / 60);
  if (!hours) return `${minutes} min`;
  return minutes % 60 ? `${hours} h ${minutes % 60} min` : `${hours} h`;
}

export function driveStatus(status: 'insufficient-stops' | 'too-many-stops' | 'no-route'): string {
  return {
    'insufficient-stops': 'Add two or more stops with map locations to calculate a drive.',
    'too-many-stops': 'A drive can include up to 25 stops. Split this itinerary across days.',
    'no-route': 'No drive connects these stops. Check their locations and road access.',
  }[status];
}

export function driveRevision(items: { id: string; type: string; lat: number | null; lng: number | null }[]): string {
  return JSON.stringify(items.map(({ id, type, lat, lng }) => [id, type, lat, lng]));
}
