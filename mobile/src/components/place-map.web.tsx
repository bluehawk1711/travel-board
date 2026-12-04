import { MapFallback } from '@/components/map-fallback';
import type { PlaceMapProps } from './place-map';

export function PlaceMap({ places, selectedId, onSelect }: PlaceMapProps) {
  return (
    <MapFallback
      items={places.map((place) => ({ id: place.placeId, title: place.name, subtitle: place.description ?? null }))}
      selectedId={selectedId}
      onSelect={onSelect}
    />
  );
}
