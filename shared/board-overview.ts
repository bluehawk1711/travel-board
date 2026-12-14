import type { BoardRole } from './collaboration';
import type { TripCoverCredit } from './trip';

export interface BoardOverview {
  id: string;
  title: string;
  description: string | null;
  destination: string | null;
  coverImageUrl: string | null;
  coverCredit: TripCoverCredit | null;
  visibility: 'PUBLIC' | 'PRIVATE';
  experienceType: string;
  startDate: string | null;
  endDate: string | null;
  startTime: string | null;
  endTime: string | null;
  completedAt: string | null;
  archivedAt: string | null;
  owner: { id: string; name: string; avatarUrl: string | null };
  role: BoardRole | null;
  memberCount: number;
  placeCount: number;
  scheduledCount: number;
  days: { id: string; title: string; number: number; date: string | null; places: number }[];
  places: {
    id: string;
    title: string;
    imageUrl: string | null;
    photoCredit: TripCoverCredit | null;
    lat: number | null;
    lng: number | null;
    canvasX: number | null;
    canvasY: number | null;
    sequence: number | null;
  }[];
  travelers: { id: string; name: string; avatarUrl: string | null }[];
  budget: { currency: string; limitMinor: number | null } | null;
  checklist: { total: number; completed: number } | null;
  itineraryRevision: number | null;
  announcement: { title: string; content: string } | null;
}

/** Lightweight, schematic previews use persisted canvas or geographic coordinates. */
export function overviewPreview(places: BoardOverview['places'], mode: 'canvas' | 'map') {
  const points = places.flatMap((place, index) => {
    if (mode === 'map' && (place.lat === null || place.lng === null)) return [];
    return [{
      id: place.id,
      label: place.title,
      sequence: place.sequence,
      x: mode === 'map' ? place.lng! : place.canvasX ?? (index % 4) * 240,
      y: mode === 'map' ? -place.lat! : place.canvasY ?? Math.floor(index / 4) * 200,
    }];
  });
  if (!points.length) return [];
  const minX = Math.min(...points.map((point) => point.x));
  const maxX = Math.max(...points.map((point) => point.x));
  const minY = Math.min(...points.map((point) => point.y));
  const maxY = Math.max(...points.map((point) => point.y));
  const scale = Math.min(248 / (maxX - minX || 1), 128 / (maxY - minY || 1));
  const offsetX = (280 - (maxX - minX) * scale) / 2;
  const offsetY = (160 - (maxY - minY) * scale) / 2;
  return points.map((point) => ({ ...point, x: (point.x - minX) * scale + offsetX, y: (point.y - minY) * scale + offsetY }));
}
