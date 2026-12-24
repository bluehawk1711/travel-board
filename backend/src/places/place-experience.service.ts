import { CACHE_MANAGER } from '@nestjs/cache-manager';
import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Cache } from 'cache-manager';
import { and, avg, count, desc, eq, isNull } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { MESSAGES } from '../common/messages';
import { PG_CONNECTION } from '../db/dbProvider';
import { boardItems, boards, placeReviews, users } from '../db/schema';
import type * as schema from '../db/schema';
import { CatalogClient } from './catalog-client.service';

const DAY_MS = 86_400_000;
const FORECAST_TTL = 60 * 60_000;

export interface DailyForecast {
  date: string;
  highC: number;
  lowC: number;
  precipitationPercent: number;
  weatherCode: number;
}

@Injectable()
export class PlaceExperienceService {
  constructor(
    @Inject(PG_CONNECTION) private readonly db: NodePgDatabase<typeof schema>,
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
    private readonly catalog: CatalogClient,
    private readonly config: ConfigService,
  ) {}

  private async location(id: string) {
    const place = (await this.catalog.get(`/places/${id}`)) as {
      latitude?: number;
      longitude?: number;
    } | null;
    if (
      typeof place?.latitude !== 'number' ||
      typeof place.longitude !== 'number'
    ) {
      throw new NotFoundException(MESSAGES.PLACES.CATALOG_NOT_FOUND);
    }
    return { latitude: place.latitude, longitude: place.longitude };
  }

  async reviews(placeId: string, userId?: string) {
    await this.location(placeId);
    const filter = eq(placeReviews.placeId, placeId);
    const [items, [totals], own] = await Promise.all([
      this.db
        .select({
          userId: users.id,
          name: users.name,
          avatarUrl: users.avatarUrl,
          rating: placeReviews.rating,
          body: placeReviews.body,
          updatedAt: placeReviews.updatedAt,
        })
        .from(placeReviews)
        .innerJoin(users, eq(users.id, placeReviews.userId))
        .where(filter)
        .orderBy(desc(placeReviews.updatedAt), desc(placeReviews.userId))
        .limit(30),
      this.db
        .select({ count: count(), average: avg(placeReviews.rating) })
        .from(placeReviews)
        .where(filter),
      userId
        ? this.db
            .select({ rating: placeReviews.rating, body: placeReviews.body })
            .from(placeReviews)
            .where(and(filter, eq(placeReviews.userId, userId)))
            .limit(1)
        : [],
    ]);
    return {
      items,
      count: totals.count,
      average: totals.average == null ? null : Number(totals.average),
      own: own[0] ?? null,
    };
  }

  async setReview(
    placeId: string,
    userId: string,
    rating: number,
    body?: string,
  ) {
    await this.location(placeId);
    const values = {
      rating,
      body: body?.trim() || null,
      updatedAt: new Date(),
    };
    await this.db
      .insert(placeReviews)
      .values({ placeId, userId, ...values })
      .onConflictDoUpdate({
        target: [placeReviews.placeId, placeReviews.userId],
        set: values,
      });
  }

  async removeReview(placeId: string, userId: string) {
    await this.db
      .delete(placeReviews)
      .where(
        and(eq(placeReviews.placeId, placeId), eq(placeReviews.userId, userId)),
      );
  }

  /** Public boards that contain this place, newest first. */
  async publicBoards(placeId: string) {
    const id = placeId.trim();
    if (!id || id.length > 200) return { items: [] };
    const rows = await this.db
      .selectDistinct({
        id: boards.id,
        title: boards.title,
        coverImageUrl: boards.coverImageUrl,
        destination: boards.destination,
        updatedAt: boards.updatedAt,
        ownerId: users.id,
        ownerName: users.name,
        ownerAvatarUrl: users.avatarUrl,
      })
      .from(boardItems)
      .innerJoin(boards, eq(boards.id, boardItems.boardId))
      .innerJoin(users, eq(users.id, boards.ownerId))
      .where(
        and(
          eq(boardItems.placeId, id),
          eq(boards.visibility, 'PUBLIC'),
          isNull(boards.archivedAt),
        ),
      )
      .orderBy(desc(boards.updatedAt))
      .limit(8);
    return {
      items: rows.map(({ ownerId, ownerName, ownerAvatarUrl, ...board }) => ({
        ...board,
        owner: { id: ownerId, name: ownerName, avatarUrl: ownerAvatarUrl },
      })),
    };
  }

  async weather(
    placeId: string,
    date: string,
  ): Promise<{ forecast: DailyForecast | null }> {
    const requested = Date.parse(`${date}T00:00:00.000Z`);
    if (
      !Number.isFinite(requested) ||
      new Date(requested).toISOString().slice(0, 10) !== date
    ) {
      throw new BadRequestException(MESSAGES.PLACES.WEATHER_DATE_INVALID);
    }
    // Account for the destination's local day, which can differ from UTC.
    const today = Math.floor(Date.now() / DAY_MS) * DAY_MS;
    if (requested < today - DAY_MS || requested > today + 16 * DAY_MS) {
      return { forecast: null };
    }
    const endpoint = this.config.get<string>('WEATHER_API_URL');
    if (!endpoint)
      throw new ServiceUnavailableException(
        MESSAGES.PLACES.WEATHER_NOT_CONFIGURED,
      );
    const { latitude, longitude } = await this.location(placeId);
    const forecast = await this.cache.wrap(
      `places:weather:v1:${latitude}:${longitude}`,
      () => this.fetchForecast(endpoint, latitude, longitude),
      FORECAST_TTL,
    );
    return { forecast: forecast.find((day) => day.date === date) ?? null };
  }

  private async fetchForecast(
    endpoint: string,
    latitude: number,
    longitude: number,
  ): Promise<DailyForecast[]> {
    try {
      const url = new URL(endpoint);
      const fields = {
        latitude: String(latitude),
        longitude: String(longitude),
        daily:
          'temperature_2m_min,temperature_2m_max,precipitation_probability_max,weather_code',
        timezone: 'auto',
        forecast_days: '16',
      };
      for (const [key, value] of Object.entries(fields))
        url.searchParams.set(key, value);
      const key = this.config.get<string>('WEATHER_API_KEY');
      if (key) url.searchParams.set('apikey', key);
      const response = await fetch(url, {
        signal: AbortSignal.timeout(4_000),
        redirect: 'error',
      });
      if (!response.ok) throw new Error(String(response.status));
      const { daily } = (await response.json()) as {
        daily: {
          time: string[];
          temperature_2m_min: (number | null)[];
          temperature_2m_max: (number | null)[];
          precipitation_probability_max: (number | null)[];
          weather_code: (number | null)[];
        };
      };
      const forecasts: DailyForecast[] = [];
      for (const [index, date] of daily.time.entries()) {
        const lowC = daily.temperature_2m_min[index];
        const highC = daily.temperature_2m_max[index];
        const precipitationPercent = daily.precipitation_probability_max[index];
        const weatherCode = daily.weather_code[index];
        if (
          typeof lowC === 'number' &&
          typeof highC === 'number' &&
          typeof precipitationPercent === 'number' &&
          typeof weatherCode === 'number'
        ) {
          forecasts.push({
            date,
            lowC,
            highC,
            precipitationPercent,
            weatherCode,
          });
        }
      }
      return forecasts;
    } catch {
      throw new ServiceUnavailableException(
        MESSAGES.PLACES.WEATHER_REQUEST_FAILED,
      );
    }
  }
}
