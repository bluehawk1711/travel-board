import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, desc, eq } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { MESSAGES } from '../common/messages';
import { PG_CONNECTION } from '../db/dbProvider';
import type { SavedPlaceSnapshot } from '../db/schema';
import * as schema from '../db/schema';
import { CatalogClient } from './catalog-client.service';
import type { SavedPlacesQueryDto } from './dto/saved-places.dto';

const { savedPlaces } = schema;

type CatalogLabel = { name: string; slug: string };

/**
 * Catalog detail is trusted upstream data, but the shape crosses a process
 * boundary — validate the fields we snapshot instead of casting blindly.
 */
function toSnapshot(value: unknown): SavedPlaceSnapshot {
  if (!value || typeof value !== 'object') {
    throw new NotFoundException(MESSAGES.SAVED_PLACES.NOT_FOUND);
  }
  const place = value as Record<string, unknown>;
  const label = (item: unknown): CatalogLabel | null => {
    if (!item || typeof item !== 'object') return null;
    const entry = item as Record<string, unknown>;
    return typeof entry.name === 'string' && typeof entry.slug === 'string'
      ? { name: entry.name, slug: entry.slug }
      : null;
  };
  const city = label(place.city);
  const region = label(place.region);
  const category = label(place.category);
  const countryEntry =
    place.country && typeof place.country === 'object'
      ? (place.country as Record<string, unknown>)
      : null;
  const countryLabel = label(place.country);
  const country =
    countryLabel && countryEntry
      ? {
          ...countryLabel,
          isoCode:
            typeof countryEntry.isoCode === 'string'
              ? countryEntry.isoCode
              : '',
        }
      : null;
  if (
    typeof place.id !== 'string' ||
    typeof place.name !== 'string' ||
    typeof place.slug !== 'string' ||
    typeof place.latitude !== 'number' ||
    typeof place.longitude !== 'number' ||
    !city ||
    !region ||
    !category ||
    !country ||
    !country.isoCode
  ) {
    throw new NotFoundException(MESSAGES.SAVED_PLACES.NOT_FOUND);
  }
  return {
    name: place.name,
    slug: place.slug,
    latitude: place.latitude,
    longitude: place.longitude,
    shortDescription:
      typeof place.shortDescription === 'string'
        ? place.shortDescription
        : null,
    formattedAddress:
      typeof place.formattedAddress === 'string'
        ? place.formattedAddress
        : null,
    primaryImageUrl:
      typeof place.primaryImageUrl === 'string' ? place.primaryImageUrl : null,
    city,
    region,
    country,
    category,
  };
}

@Injectable()
export class SavedPlacesService {
  constructor(
    @Inject(PG_CONNECTION) private readonly db: NodePgDatabase<typeof schema>,
    private readonly catalog: CatalogClient,
  ) {}

  async list(userId: string, { limit = 24, offset = 0 }: SavedPlacesQueryDto) {
    const rows = await this.db
      .select({
        placeId: savedPlaces.placeId,
        snapshot: savedPlaces.snapshot,
        savedAt: savedPlaces.createdAt,
      })
      .from(savedPlaces)
      .where(eq(savedPlaces.userId, userId))
      .orderBy(desc(savedPlaces.createdAt), desc(savedPlaces.placeId))
      .limit(limit + 1)
      .offset(offset);

    return {
      items: rows.slice(0, limit).map(({ savedAt, ...row }) => ({
        ...row,
        savedAt: savedAt.toISOString(),
      })),
      nextOffset: rows.length > limit ? offset + limit : null,
    };
  }

  async ids(userId: string) {
    const rows = await this.db
      .select({ placeId: savedPlaces.placeId })
      .from(savedPlaces)
      .where(eq(savedPlaces.userId, userId));
    return { placeIds: rows.map((row) => row.placeId) };
  }

  async save(userId: string, placeId: string) {
    // Only the first-party catalog can be saved. Consumer-gated commercial
    // providers keep their results transient until their display/retention
    // contract is reviewed.
    const details = await this.catalog.get(`/places/${placeId}`);
    const snapshot = toSnapshot(details);
    await this.db
      .insert(savedPlaces)
      .values({ userId, placeId, snapshot })
      .onConflictDoNothing();
    return { saved: true, place: { placeId, snapshot } };
  }

  async remove(userId: string, placeId: string) {
    await this.db
      .delete(savedPlaces)
      .where(
        and(eq(savedPlaces.userId, userId), eq(savedPlaces.placeId, placeId)),
      );
    return { saved: false };
  }
}
