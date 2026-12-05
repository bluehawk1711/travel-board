import { createHash } from 'node:crypto';
import {
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CacheableMemory } from 'cacheable';
import type { TravelMode } from '../../../shared/trip-itinerary';
import { isDestination } from '../../../shared/travel-workspace';
import type { AuthUser } from '../auth/auth.service';
import { MESSAGES } from '../common/messages';
import { BoardsService } from './boards.service';

type Coordinate = [longitude: number, latitude: number];
type RouteMetrics = { distance: number; duration: number };
type Route = RouteMetrics & { legs: RouteMetrics[]; coordinates: Coordinate[] };
type DriveLeg = {
  fromId: string;
  toId: string;
  distanceMeters: number;
  durationSeconds: number;
};
export type BoardDrive =
  | {
      status: 'insufficient-stops' | 'too-many-stops' | 'no-route';
      stopCount: number;
    }
  | {
      status: 'ready';
      stopCount: number;
      distanceMeters: number;
      durationSeconds: number;
      legs: DriveLeg[];
      coordinates: Coordinate[];
    };

const MAX_STOPS = 25;
const MAX_VERTICES = 12_000;
const ROUTING_URLS: Record<TravelMode, string | undefined> = {
  driving: 'ROUTING_API_URL',
  walking: 'ROUTING_WALKING_API_URL',
  cycling: 'ROUTING_CYCLING_API_URL',
  transit: undefined,
};

function coordinate(value: unknown): value is Coordinate {
  if (!Array.isArray(value) || value.length !== 2) return false;
  const [lng, lat] = value as unknown[];
  return (
    typeof lng === 'number' &&
    Math.abs(lng) <= 180 &&
    typeof lat === 'number' &&
    Math.abs(lat) <= 90
  );
}

function validMetrics(value: unknown): value is RouteMetrics {
  if (!value || typeof value !== 'object') return false;
  const { distance, duration } = value as Partial<RouteMetrics>;
  return (
    typeof distance === 'number' &&
    Number.isFinite(distance) &&
    distance >= 0 &&
    typeof duration === 'number' &&
    Number.isFinite(duration) &&
    duration >= 0
  );
}

@Injectable()
export class BoardDrivingService {
  private readonly cache = new CacheableMemory({
    lruSize: 64,
    ttl: 30 * 60_000,
  });
  private readonly pending = new Map<string, Promise<Route | null>>();

  constructor(
    private readonly config: ConfigService,
    private readonly boards: BoardsService,
  ) {}

  async forDay(
    boardId: string,
    dayId: string,
    viewer?: AuthUser,
    mode: TravelMode = 'driving',
  ): Promise<BoardDrive> {
    const board = await this.boards.findOne(boardId, viewer);
    const day = board.sections.find((section) => section.id === dayId);
    if (!day || day.isUnscheduled)
      throw new NotFoundException(MESSAGES.BOARDS.SECTION_NOT_IN_BOARD);
    return this.forStops(day.items, mode);
  }

  async forStops(
    items: {
      id: string;
      type: string;
      lat: number | null;
      lng: number | null;
    }[],
    mode: TravelMode,
  ): Promise<BoardDrive> {
    const stops = items.flatMap((item) => {
      const pair: unknown = [item.lng, item.lat];
      return isDestination(item) && coordinate(pair)
        ? [{ id: item.id, pair }]
        : [];
    });
    const stopCount = stops.length;
    if (stopCount < 2) return { status: 'insufficient-stops', stopCount };
    if (stopCount > MAX_STOPS) return { status: 'too-many-stops', stopCount };
    const path = stops
      .map(({ pair }) => pair.map((degree) => degree.toFixed(6)).join(','))
      .join(';');
    const route = await this.route(path, stopCount, mode);
    if (!route) return { status: 'no-route', stopCount };

    return {
      status: 'ready',
      stopCount,
      distanceMeters: route.distance,
      durationSeconds: route.duration,
      coordinates: route.coordinates,
      legs: route.legs.map((leg, index) => ({
        fromId: stops[index].id,
        toId: stops[index + 1].id,
        distanceMeters: leg.distance,
        durationSeconds: leg.duration,
      })),
    };
  }

  private async route(
    path: string,
    stopCount: number,
    mode: TravelMode,
  ): Promise<Route | null> {
    const env = ROUTING_URLS[mode];
    const base = env && this.config.get<string>(env)?.trim();
    if (!base) {
      throw new ServiceUnavailableException(
        MESSAGES.BOARDS.ROUTING_NOT_CONFIGURED,
      );
    }
    const key = createHash('sha256')
      .update(base)
      .update('\0')
      .update(mode)
      .update('\0')
      .update(path)
      .digest('hex');
    const hit = this.cache.get<{ route: Route | null }>(key);
    if (hit) return hit.route;
    const pending = this.pending.get(key);
    if (pending) return pending;
    if (this.pending.size >= 12) {
      throw new ServiceUnavailableException(
        MESSAGES.BOARDS.ROUTING_UNAVAILABLE,
      );
    }
    const fetchRoute = this.request(base, path, stopCount, mode)
      .then((route) => {
        this.cache.set(key, { route });
        return route;
      })
      .finally(() => {
        this.pending.delete(key);
      });
    this.pending.set(key, fetchRoute);
    return fetchRoute;
  }

  private async request(
    base: string,
    path: string,
    stopCount: number,
    mode: TravelMode,
  ): Promise<Route | null> {
    try {
      const url = new URL(base);
      if (
        !['http:', 'https:'].includes(url.protocol) ||
        url.username ||
        url.password
      ) {
        throw new Error();
      }
      url.pathname = `${url.pathname.replace(/\/$/, '')}/route/v1/${mode}/${path}`;
      url.search = '';
      url.searchParams.set('geometries', 'geojson');
      url.searchParams.set('overview', 'simplified');
      url.searchParams.set('steps', 'false');
      url.searchParams.set('skip_waypoints', 'true');
      // Avoid routing from a road far away from the selected stop.
      url.searchParams.set(
        'radiuses',
        Array<string>(stopCount).fill('500').join(';'),
      );
      const response = await fetch(url, {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'Outscout/1.0 (https://outscout.app)',
        },
        redirect: 'error',
        signal: AbortSignal.timeout(7_000),
      });
      if (!response.ok && response.status !== 400) {
        await response.body?.cancel();
        throw new Error();
      }
      const result = (await response.json()) as {
        code?: string;
        routes?: {
          geometry?: { type?: string; coordinates?: unknown };
          legs?: unknown;
        }[];
      };
      if (result.code === 'NoRoute' || result.code === 'NoSegment') return null;
      const route = result.routes?.[0];
      const shape = route?.geometry;
      if (
        !response.ok ||
        result.code !== 'Ok' ||
        !route ||
        !validMetrics(route) ||
        !Array.isArray(route.legs) ||
        route.legs.length !== stopCount - 1 ||
        !route.legs.every(validMetrics) ||
        shape?.type !== 'LineString' ||
        !Array.isArray(shape.coordinates) ||
        shape.coordinates.length < 2 ||
        shape.coordinates.length > MAX_VERTICES ||
        !shape.coordinates.every(coordinate)
      ) {
        throw new Error();
      }
      return {
        distance: route.distance,
        duration: route.duration,
        legs: route.legs,
        coordinates: shape.coordinates,
      };
    } catch {
      throw new ServiceUnavailableException(
        MESSAGES.BOARDS.ROUTING_UNAVAILABLE,
      );
    }
  }
}
