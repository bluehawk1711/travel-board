import { Injectable } from '@nestjs/common';
import { pointToLineDistance } from '@turf/point-to-line-distance';
import type { AuthUser } from '../auth/auth.service';
import { CatalogClient } from '../places/catalog-client.service';
import { BoardDrivingService } from './board-driving.service';

interface CatalogPlace {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  shortDescription: string | null;
  formattedAddress: string | null;
  primaryImageUrl: string | null;
  category: { name: string; slug: string };
}
interface CatalogPage {
  items: CatalogPlace[];
  nextOffset: number | null;
}
export interface DrivePlaces {
  items: (CatalogPlace & { distanceMeters: number })[];
  limited: boolean;
}

function longitude(value: number): number {
  return ((((value + 180) % 360) + 360) % 360) - 180;
}

@Injectable()
export class BoardDrivePlacesService {
  constructor(
    private readonly driving: BoardDrivingService,
    private readonly catalog: CatalogClient,
  ) {}

  async search(
    boardId: string,
    dayId: string,
    radiusKm: number,
    query: string | undefined,
    viewer?: AuthUser,
  ): Promise<DrivePlaces> {
    const route = await this.driving.forDay(boardId, dayId, viewer);
    if (route.status !== 'ready') return { items: [], limited: false };

    const line = {
      type: 'LineString' as const,
      coordinates: route.coordinates,
    };
    const center = route.coordinates[0][0];
    const longitudes = route.coordinates.map(
      ([lng]) => center + longitude(lng - center),
    );
    const latitudes = route.coordinates.map(([, lat]) => lat);
    const south = Math.min(...latitudes);
    const north = Math.max(...latitudes);
    const latPadding = radiusKm / 110;
    const extreme = Math.min(
      89.99,
      Math.max(Math.abs(south), Math.abs(north)) + latPadding,
    );
    const lngPadding = latPadding / Math.cos((extreme * Math.PI) / 180);
    const west = Math.min(...longitudes) - lngPadding;
    const east = Math.max(...longitudes) + lngPadding;
    const bounds = {
      west: east - west >= 360 ? -180 : longitude(west),
      east: east - west >= 360 ? 180 : longitude(east),
      south: Math.max(-90, south - latPadding),
      north: Math.min(90, north + latPadding),
    };

    const candidates: CatalogPlace[] = [];
    let offset: number | null = 0;
    // Cap work on long routes and expose when more catalog candidates exist.
    for (let page = 0; page < 2 && offset !== null; page += 1) {
      const result = (await this.catalog.get('/places', {
        ...bounds,
        q: query,
        limit: 100,
        offset,
      })) as CatalogPage;
      candidates.push(...result.items);
      offset = result.nextOffset;
    }
    const found = candidates
      .flatMap((place) => {
        const distanceMeters = pointToLineDistance(
          [place.longitude, place.latitude],
          line,
          { units: 'meters' },
        );
        return distanceMeters <= radiusKm * 1000
          ? [{ ...place, distanceMeters }]
          : [];
      })
      .sort(
        (a, b) =>
          a.distanceMeters - b.distanceMeters || a.id.localeCompare(b.id),
      );
    return {
      items: found.slice(0, 20),
      limited: offset !== null || found.length > 20,
    };
  }
}
