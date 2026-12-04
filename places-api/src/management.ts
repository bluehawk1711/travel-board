import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import {
  asc,
  and,
  count,
  desc,
  eq,
  getTableName,
  ilike,
  isNotNull,
  isNull,
  type InferInsertModel,
} from "drizzle-orm";
import type {
  AnyPgColumn,
  PgTable,
  PgUpdateSetSource,
} from "drizzle-orm/pg-core";
import type { CatalogDatabase } from "./db/connection";
import {
  catalogActions,
  categories,
  cities,
  countries,
  placeImages,
  places,
  regions,
} from "./db/schema";
import type { NewPlaceImage, PlaceImage } from "./db/schema";

export const catalogModels = {
  places,
  cities,
  states: regions,
  countries,
  categories,
};

const name = { type: "string", minLength: 1, maxLength: 160, pattern: "\\S" };
const slug = { ...name, maxLength: 120, pattern: "^[a-z0-9]+(?:-[a-z0-9]+)*$" };
const text = (maxLength: number) => ({ type: ["string", "null"], maxLength });
const identifier = {
  type: "string",
  pattern: "^[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$",
};
const coords = {
  latitude: { type: "number", minimum: -90, maximum: 90 },
  longitude: { type: "number", minimum: -180, maximum: 180 },
};
const feature = { type: "boolean" };
const geography = { name, slug, active: feature };
const description = {
  description: text(3000),
  displayOrder: { type: "integer", minimum: 0, maximum: 10000 },
};

export const managementFields = {
  countries: {
    properties: {
      ...geography,
      isoCode: { type: "string", pattern: "^[A-Z]{2}$" },
    },
    required: ["name", "slug", "isoCode"],
  },
  states: {
    properties: { ...geography, ...description, countryId: identifier },
    required: ["name", "slug", "countryId"],
  },
  cities: {
    properties: {
      ...geography,
      ...description,
      ...coords,
      countryId: identifier,
      regionId: identifier,
      featured: feature,
    },
    required: [
      "name",
      "slug",
      "countryId",
      "regionId",
      "latitude",
      "longitude",
    ],
  },
  categories: {
    properties: {
      ...geography,
      ...description,
      icon: text(80),
      color: text(20),
    },
    required: ["name", "slug"],
  },
  places: {
    properties: {
      name,
      slug,
      ...coords,
      countryId: identifier,
      regionId: identifier,
      cityId: identifier,
      categoryId: identifier,
      shortDescription: text(500),
      description: text(3000),
      formattedAddress: text(500),
      searchAliases: { type: "string", maxLength: 600 },
      tags: { type: "string", maxLength: 300 },
      openingHours: text(600),
      featured: feature,
      published: feature,
    },
    required: [
      "name",
      "slug",
      "countryId",
      "regionId",
      "cityId",
      "categoryId",
      "latitude",
      "longitude",
    ],
  },
} as const;

export function verifyInternalKey(
  expected: string,
  supplied: string | undefined,
) {
  if (!supplied) return false;
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(expected), digest(supplied));
}

type ManagedTable = PgTable & { id: AnyPgColumn; name: AnyPgColumn };
export type CatalogManagementDatabase = Pick<
  CatalogDatabase,
  "select" | "transaction"
>;

export function catalogManagement<T extends ManagedTable>(
  table: T,
  db: CatalogManagementDatabase,
) {
  async function list(query: { offset?: number; limit?: number; q?: string }) {
    const offset = query.offset ?? 0;
    const limit = query.limit ?? 40;
    const escaped = query.q?.trim().replace(/[\\%_]/g, "\\$&");
    const rows = await db
      .select()
      .from(table as PgTable)
      .where(escaped ? ilike(table.name, `%${escaped}%`) : undefined)
      .orderBy(asc(table.name), asc(table.id))
      .limit(limit + 1)
      .offset(offset);
    return {
      items: rows.slice(0, limit),
      nextOffset: rows.length > limit ? offset + limit : null,
    };
  }

  async function create(input: InferInsertModel<T>, actorId: string) {
    return db.transaction(async (tx) => {
      const [row] = await tx
        .insert(table)
        .values(input)
        .returning({ id: table.id });
      await tx.insert(catalogActions).values({
        actorId,
        targetId: String(row.id),
        resource: getTableName(table),
        action: "created",
      });
      return row;
    });
  }

  async function update(
    id: string,
    input: PgUpdateSetSource<T>,
    actorId: string,
  ) {
    return db.transaction(async (tx) => {
      const [row] = await tx
        .update(table)
        .set(input)
        .where(eq(table.id, id))
        .returning({ id: table.id });
      if (row)
        await tx.insert(catalogActions).values({
          actorId,
          targetId: id,
          resource: getTableName(table),
          action: "updated",
        });
      return row;
    });
  }

  return { list, create, update };
}

export const managementId = identifier;

export const photoEditFields = {
  sourceUrl: { type: "string", maxLength: 1000, pattern: "^https://[^\\s]+$" },
  creator: { ...name, maxLength: 260 },
  licenseId: { ...name, maxLength: 120 },
  licenseUrl: { type: "string", maxLength: 1000, pattern: "^https://[^\\s]+$" },
  attribution: { ...name, maxLength: 900 },
  makePrimary: { type: "boolean", const: true },
};

export type PhotoEdit = Partial<
  Pick<
    PlaceImage,
    "sourceUrl" | "creator" | "licenseId" | "licenseUrl" | "attribution"
  >
> & { makePrimary?: true };

export function listManagedPhotos(
  db: CatalogManagementDatabase,
  placeId: string,
  offset = 0,
  limit = 40,
) {
  return db
    .select({
      id: placeImages.id,
      publicUrl: placeImages.publicUrl,
      sourceUrl: placeImages.sourceUrl,
      creator: placeImages.creator,
      licenseId: placeImages.licenseId,
      licenseUrl: placeImages.licenseUrl,
      attribution: placeImages.attribution,
      width: placeImages.width,
      height: placeImages.height,
      sizeBytes: placeImages.sizeBytes,
      primary: placeImages.primary,
    })
    .from(placeImages)
    .where(eq(placeImages.placeId, placeId))
    .orderBy(desc(placeImages.primary), asc(placeImages.id))
    .limit(limit + 1)
    .offset(offset);
}

export const photoAttachFields = {
  publicUrl: { type: "string", maxLength: 1000, pattern: "^https://[^\\s]+$" },
  sourceUrl: { type: "string", maxLength: 1000, pattern: "^https://[^\\s]+$" },
  creator: { ...name, maxLength: 260 },
  licenseId: { ...name, maxLength: 120 },
  licenseUrl: { type: "string", maxLength: 1000, pattern: "^https://[^\\s]+$" },
  attribution: { ...name, maxLength: 900 },
  width: { type: "integer", minimum: 1, maximum: 20_000 },
  height: { type: "integer", minimum: 1, maximum: 20_000 },
  sizeBytes: { type: "integer", minimum: 1, maximum: 50_000_000 },
  makePrimary: { type: "boolean" },
};

export type PhotoAttach = Pick<
  NewPlaceImage,
  | "publicUrl"
  | "sourceUrl"
  | "creator"
  | "licenseId"
  | "licenseUrl"
  | "attribution"
  | "width"
  | "height"
  | "sizeBytes"
> & { makePrimary?: boolean };

/**
 * Derives the storage key from the public object path so an attached photo is
 * identifiable and unique per place without asking operators for infrastructure
 * details. A URL without a path falls back to a generated admin key.
 */
function storageKeyFrom(publicUrl: string): string {
  try {
    const path = new URL(publicUrl).pathname.replace(/^\/+/, "");
    if (path) return path.slice(0, 500);
  } catch {
    // Validated as an https URL before this runs; fall through defensively.
  }
  return `admin/${randomUUID()}`;
}

export function attachManagedPhoto(
  db: CatalogManagementDatabase,
  placeId: string,
  actorId: string,
  { makePrimary, ...input }: PhotoAttach,
) {
  return db.transaction(async (tx) => {
    const [place] = await tx
      .select({ id: places.id })
      .from(places)
      .where(eq(places.id, placeId))
      .for("update");
    if (!place) return null;
    if (makePrimary) {
      await tx
        .update(placeImages)
        .set({ primary: false })
        .where(
          and(eq(placeImages.placeId, placeId), eq(placeImages.primary, true)),
        );
    }
    const [photo] = await tx
      .insert(placeImages)
      .values({
        ...input,
        placeId,
        storageKey: storageKeyFrom(input.publicUrl),
        primary: makePrimary ?? false,
      })
      .returning({ id: placeImages.id });
    if (makePrimary) {
      await tx
        .update(places)
        .set({ primaryImageUrl: input.publicUrl, updatedAt: new Date() })
        .where(eq(places.id, placeId));
    }
    await tx.insert(catalogActions).values({
      actorId,
      targetId: photo.id,
      resource: "place_images",
      action: "photo_added",
    });
    return { id: photo.id };
  });
}

export function removeManagedPhoto(
  db: CatalogManagementDatabase,
  placeId: string,
  photoId: string,
  actorId: string,
) {
  return db.transaction(async (tx) => {
    const where = and(
      eq(placeImages.placeId, placeId),
      eq(placeImages.id, photoId),
    );
    const [photo] = await tx
      .select({ id: placeImages.id, primary: placeImages.primary })
      .from(placeImages)
      .where(where)
      .for("update");
    if (!photo) return null;
    await tx.delete(placeImages).where(where);
    if (photo.primary) {
      await tx
        .update(places)
        .set({ primaryImageUrl: null, updatedAt: new Date() })
        .where(eq(places.id, placeId));
    }
    await tx.insert(catalogActions).values({
      actorId,
      targetId: photoId,
      resource: "place_images",
      action: "photo_removed",
    });
    return { deleted: true as const };
  });
}

/**
 * Import readiness: how much of the catalog is published and photographed,
 * plus the published places still missing a primary image. The actual import
 * remains the reviewed CLI; this report is the operator's verification view.
 */
export async function catalogImportReport(db: CatalogManagementDatabase) {
  const [placesTotal, placesPublished, placesWithPhoto, photos, cityTotal, countryTotal, categoryTotal] =
    await Promise.all([
      db.select({ value: count() }).from(places),
      db
        .select({ value: count() })
        .from(places)
        .where(eq(places.published, true)),
      db
        .select({ value: count() })
        .from(places)
        .where(
          and(eq(places.published, true), isNotNull(places.primaryImageUrl)),
        ),
      db.select({ value: count() }).from(placeImages),
      db.select({ value: count() }).from(cities),
      db.select({ value: count() }).from(countries),
      db.select({ value: count() }).from(categories),
    ]);

  const total = Number(placesTotal[0]?.value ?? 0);
  const published = Number(placesPublished[0]?.value ?? 0);
  const withPhoto = Number(placesWithPhoto[0]?.value ?? 0);

  const missingPhotoSamples = await db
    .select({ id: places.id, name: places.name, slug: places.slug })
    .from(places)
    .where(and(eq(places.published, true), isNull(places.primaryImageUrl)))
    .orderBy(asc(places.name))
    .limit(10);

  return {
    places: {
      total,
      published,
      drafts: total - published,
      withPrimaryPhoto: withPhoto,
      missingPrimaryPhoto: published - withPhoto,
    },
    photos: Number(photos[0]?.value ?? 0),
    geography: {
      countries: Number(countryTotal[0]?.value ?? 0),
      cities: Number(cityTotal[0]?.value ?? 0),
      categories: Number(categoryTotal[0]?.value ?? 0),
    },
    missingPhotoSamples,
  };
}

export function editManagedPhoto(
  db: CatalogManagementDatabase,
  placeId: string,
  photoId: string,
  actorId: string,
  { makePrimary, ...fields }: PhotoEdit,
) {
  return db.transaction(async (tx) => {
    const [place] = await tx
      .select({ id: places.id })
      .from(places)
      .where(eq(places.id, placeId))
      .for("update");
    if (!place) return null;
    const where = and(
      eq(placeImages.placeId, placeId),
      eq(placeImages.id, photoId),
    );
    const [photo] = await tx
      .select({ id: placeImages.id, publicUrl: placeImages.publicUrl })
      .from(placeImages)
      .where(where)
      .limit(1);
    if (!photo) return null;
    if (makePrimary) {
      await tx
        .update(placeImages)
        .set({ primary: false })
        .where(
          and(eq(placeImages.placeId, placeId), eq(placeImages.primary, true)),
        );
    }
    await tx
      .update(placeImages)
      .set({ ...fields, ...(makePrimary ? { primary: true } : {}) })
      .where(where);
    if (makePrimary) {
      await tx
        .update(places)
        .set({ primaryImageUrl: photo.publicUrl, updatedAt: new Date() })
        .where(eq(places.id, placeId));
    }
    await tx
      .insert(catalogActions)
      .values({
        actorId,
        targetId: photoId,
        resource: "place_images",
        action: makePrimary ? "primary_set" : "attribution_updated",
      });
    return { id: photoId };
  });
}
