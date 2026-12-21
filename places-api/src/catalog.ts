import { and, asc, desc, eq, gte, inArray, lte, or, sql, type SQL } from "drizzle-orm";
import type { CatalogDatabase } from "./db/connection";
import {
  categories,
  cities,
  countries,
  placeImages,
  places,
  regions,
} from "./db/schema";
import { CatalogCache } from "./cache";
import type { WikipediaGeoSearch, WikipediaPhoto } from "./wikipedia";
import { wikipediaImage, withDeadline } from "./providers/wiki-images";

const SEARCH_TTL = 5 * 60_000;
const DETAILS_TTL = 30 * 60_000;
const GEOGRAPHY_TTL = 60 * 60_000;
const EARTH_RADIUS_METERS = 6_371_008.8;
/** One feed page never triggers more than this many Wikipedia lookups. */
const LIST_IMAGE_LOOKUPS = 12;
const IMAGE_CONCURRENCY = 6;
const IMAGE_BUDGET_MS = 3_000;

export interface PlaceQuery {
  q?: string;
  country?: string;
  region?: string;
  city?: string;
  category?: string;
  destination?: string;
  west?: number;
  south?: number;
  east?: number;
  north?: number;
  lat?: number;
  lng?: number;
  radius?: number;
  limit?: number;
  offset?: number;
}

type SearchMode = "list" | "autocomplete" | "featured" | "nearby";
type Geography = "cities" | "states" | "countries" | "categories";

/** Shape the feed image filler needs from a catalog row. */
interface CatalogFeedRow {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  primaryImageUrl: string | null;
}

/**
 * The write half of the catalog connection, declared structurally so both the
 * node-postgres pool and the test driver satisfy it. Only the image
 * write-through needs it.
 */
type ImageWriter = {
  update: (table: typeof places) => {
    set: (values: { primaryImageUrl: string }) => {
      where: (condition: SQL) => PromiseLike<unknown>;
    };
  };
};

type CatalogStore = Pick<CatalogDatabase, "select"> & ImageWriter;

function asQuery(value?: string) {
  return (
    value?.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase() ||
    undefined
  );
}

function escapeLike(value: string) {
  return value.replace(/[\\%_]/g, "\\$&");
}

const visible = and(
  eq(places.published, true),
  eq(countries.active, true),
  eq(regions.active, true),
  eq(cities.active, true),
  eq(categories.active, true),
);

const locationFields = {
  id: places.id,
  name: places.name,
  slug: places.slug,
  latitude: places.latitude,
  longitude: places.longitude,
  shortDescription: places.shortDescription,
  formattedAddress: places.formattedAddress,
  primaryImageUrl: places.primaryImageUrl,
  featured: places.featured,
  country: {
    name: countries.name,
    slug: countries.slug,
    isoCode: countries.isoCode,
  },
  region: { name: regions.name, slug: regions.slug },
  city: { name: cities.name, slug: cities.slug },
  category: { name: categories.name, slug: categories.slug },
};

export class Catalog {
  private readonly cache: CatalogCache;

  constructor(
    private readonly db: CatalogStore,
    private readonly wikipedia?: Pick<WikipediaGeoSearch, "photoForPlace">,
  ) {
    this.cache = new CatalogCache();
  }

  /** Shared free Wikipedia client, reused by the provider image filler. */
  get imageSource(): Pick<WikipediaGeoSearch, "photoForPlace"> | undefined {
    return this.wikipedia;
  }

  private async wikipediaPhoto(place: {
    name: string;
    latitude: number;
    longitude: number;
  }): Promise<WikipediaPhoto | null> {
    if (!this.wikipedia) return null;
    try {
      return await this.wikipedia.photoForPlace(place);
    } catch {
      return null;
    }
  }

  /**
   * Feed rows with no photo get a free Wikipedia thumbnail. Resolved URLs are
   * written back to `places.primary_image_url`, so the external lookup happens
   * once per place instead of on every page view (the process cache is
   * cleared on restart, the database is not).
   */
  private async fillMissingImages<Row extends CatalogFeedRow>(
    rows: Row[],
  ): Promise<Row[]> {
    if (!this.wikipedia || rows.length === 0) return rows;
    const targets = rows
      .filter(
        (row) =>
          !row.primaryImageUrl &&
          row.name.trim() &&
          Number.isFinite(row.latitude) &&
          Number.isFinite(row.longitude) &&
          Math.abs(row.latitude) <= 90 &&
          Math.abs(row.longitude) <= 180,
      )
      .slice(0, LIST_IMAGE_LOOKUPS);
    if (targets.length === 0) return rows;

    const deadline = Date.now() + IMAGE_BUDGET_MS;
    const resolved = new Map<string, string>();
    let cursor = 0;
    const worker = async (): Promise<void> => {
      while (cursor < targets.length) {
        const row = targets[cursor++];
        const remaining = deadline - Date.now();
        if (remaining <= 0) return;
        const photo = await withDeadline(
          this.wikipediaPhoto({
            name: row.name,
            latitude: row.latitude,
            longitude: row.longitude,
          }),
          remaining,
          null,
        );
        if (photo) resolved.set(row.id, wikipediaImage(photo).imageUrl);
      }
    };
    await Promise.all(
      Array.from({ length: Math.min(IMAGE_CONCURRENCY, targets.length) }, () =>
        worker(),
      ),
    );
    if (resolved.size === 0) return rows;

    for (const [id, primaryImageUrl] of resolved) {
      try {
        await this.db
          .update(places)
          .set({ primaryImageUrl })
          .where(eq(places.id, id));
      } catch {
        // Best effort: a failed write-through only costs the next lookup.
      }
    }
    return rows.map((row) =>
      resolved.has(row.id)
        ? { ...row, primaryImageUrl: resolved.get(row.id)! }
        : row,
    );
  }

  list(input: PlaceQuery, mode: SearchMode) {
    const { west, south, east, north, lat, lng } = input;
    const q = asQuery(input.q);
    const destination = asQuery(input.destination);
    const country = asQuery(input.country);
    const region = asQuery(input.region);
    const city = asQuery(input.city);
    const category = asQuery(input.category);
    const limit = input.limit ?? (mode === "autocomplete" ? 8 : 24);
    const offset = input.offset ?? 0;
    const radius = mode === "nearby" ? (input.radius ?? 10_000) : undefined;
    const key = JSON.stringify([
      mode,
      q,
      destination,
      country,
      region,
      city,
      category,
      west,
      south,
      east,
      north,
      lat,
      lng,
      radius,
      limit,
      offset,
    ]);

    return this.cache.read(key, SEARCH_TTL, async () => {
      const pattern = q ? `%${escapeLike(q)}%` : undefined;
      const lowerName = sql`lower(${places.name})`;
      const lowerAliases = sql`lower(${places.searchAliases})`;
      const textFilter =
        pattern && q
          ? or(
              sql`${lowerName} like ${pattern}`,
              sql`${lowerAliases} like ${pattern}`,
              sql`lower(${cities.name}) like ${pattern}`,
              sql`lower(${regions.name}) like ${pattern}`,
              q.length >= 3 ? sql`${lowerName} % ${q}` : undefined,
            )
          : undefined;
      const textRank = q
        ? sql`case
        when ${lowerName} = ${q} then 4
        when ${lowerName} like ${`${escapeLike(q)}%`} then 3
        when ${lowerName} like ${pattern} then 2
        when ${lowerAliases} like ${pattern} then 1
        else similarity(${lowerName}, ${q}) end`
        : undefined;
      const destinationRank = destination
        ? sql`case when lower(${cities.name}) = ${destination}
        or ${cities.slug} = ${destination} or lower(${regions.name}) = ${destination}
        or ${regions.slug} = ${destination} then 1 else 0 end`
        : undefined;

      const longitudeFilter =
        west !== undefined && east !== undefined
          ? west <= east
            ? and(gte(places.longitude, west), lte(places.longitude, east))
            : or(gte(places.longitude, west), lte(places.longitude, east))
          : undefined;
      const distance =
        lat !== undefined && lng !== undefined && radius !== undefined
          ? sql<number>`${EARTH_RADIUS_METERS} * acos(least(1, greatest(-1,
            sin(radians(${places.latitude})) * sin(radians(${lat}::double precision)) +
            cos(radians(${places.latitude})) * cos(radians(${lat}::double precision)) *
            cos(radians(${places.longitude} - ${lng}::double precision)))))`
          : null;
      const latitudeDelta =
        radius === undefined
          ? 0
          : ((radius / EARTH_RADIUS_METERS) * 180) / Math.PI;

      const rows = await this.db
        .select({
          ...locationFields,
          distanceMeters: distance ?? sql<null>`null`,
        })
        .from(places)
        .innerJoin(countries, eq(places.countryId, countries.id))
        .innerJoin(regions, eq(places.regionId, regions.id))
        .innerJoin(cities, eq(places.cityId, cities.id))
        .innerJoin(categories, eq(places.categoryId, categories.id))
        .where(
          and(
            visible,
            textFilter,
            country
              ? or(
                  eq(countries.slug, country),
                  eq(countries.isoCode, country.toUpperCase()),
                )
              : undefined,
            region ? eq(regions.slug, region) : undefined,
            city ? eq(cities.slug, city) : undefined,
            category ? eq(categories.slug, category) : undefined,
            mode === "featured" ? eq(places.featured, true) : undefined,
            longitudeFilter,
            south === undefined ? undefined : gte(places.latitude, south),
            north === undefined ? undefined : lte(places.latitude, north),
            lat === undefined || !distance
              ? undefined
              : and(
                  gte(places.latitude, lat - latitudeDelta),
                  lte(places.latitude, lat + latitudeDelta),
                  sql`${distance} <= ${radius}`,
                ),
          ),
        )
        .orderBy(
          ...(destinationRank ? [desc(destinationRank)] : []),
          ...(textRank ? [desc(textRank)] : []),
          ...(distance ? [asc(distance)] : []),
          desc(places.featured),
          asc(places.name),
          asc(places.id),
        )
        .limit(limit + 1)
        .offset(offset);

      return {
        items: await this.fillMissingImages(rows.slice(0, limit)),
        nextOffset: rows.length > limit ? offset + limit : null,
      };
    });
  }

  detail(id: string) {
    return this.cache.read(`place:${id}`, DETAILS_TTL, async () => {
      const [place] = await this.db
        .select({
          ...locationFields,
          description: places.description,
          tags: places.tags,
          openingHours: places.openingHours,
          sourceUrl: places.sourceUrl,
          wikidataId: places.wikidataId,
          overtureId: places.overtureId,
          updatedAt: places.updatedAt,
        })
        .from(places)
        .innerJoin(countries, eq(places.countryId, countries.id))
        .innerJoin(regions, eq(places.regionId, regions.id))
        .innerJoin(cities, eq(places.cityId, cities.id))
        .innerJoin(categories, eq(places.categoryId, categories.id))
        .where(and(visible, eq(places.id, id)))
        .limit(1);
      let resolved = place ?? null;
      if (resolved && !resolved.primaryImageUrl) {
        const wiki = await this.wikipediaPhoto(resolved);
        if (wiki) resolved = { ...resolved, primaryImageUrl: wiki.thumbnailUrl };
      }
      return {
        place: resolved
          ? {
              ...resolved,
              tags: [...new Set(resolved.tags.split(",").map((tag) => tag.trim()).filter(Boolean))],
              navigationUrl: `https://www.google.com/maps/dir/?api=1&destination=${resolved.latitude},${resolved.longitude}`,
            }
          : null,
      };
    });
  }

  photos(id: string) {
    return this.cache.read(`photos:${id}`, DETAILS_TTL, async () => {
      const { place } = await this.detail(id);
      if (!place) return { photos: null };
      const photos: Array<{
        id: string;
        publicUrl: string;
        sourceUrl: string;
        creator: string;
        licenseId: string;
        licenseUrl: string;
        attribution: string;
        width: number;
        height: number;
        primary: boolean;
      }> = await this.db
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
          primary: placeImages.primary,
        })
        .from(placeImages)
        .where(eq(placeImages.placeId, id))
        .orderBy(desc(placeImages.primary), asc(placeImages.id))
        .limit(50);
      if (photos.length === 0) {
        const wiki = await this.wikipediaPhoto(place);
        if (wiki) {
          photos.push({
            id: `wikipedia:${wiki.pageId}`,
            publicUrl: wiki.thumbnailUrl,
            sourceUrl: wiki.pageUrl,
            creator: "Wikipedia contributors",
            licenseId: "Free license",
            licenseUrl: "https://en.wikipedia.org/wiki/Wikipedia:Copyrights",
            attribution: `Wikipedia · ${wiki.title}`,
            width: wiki.width,
            height: wiki.height,
            primary: true,
          });
        }
      }
      return { photos };
    });
  }

  geography(kind: Geography, offset: number, limit: number) {
    return this.cache.read(
      `geo:${kind}:${offset}:${limit}`,
      GEOGRAPHY_TTL,
      async () => {
        const paging = { offset, limit: limit + 1 };
        const items = await this.loadGeography(kind, paging);
        return {
          items: items.slice(0, limit),
          nextOffset: items.length > limit ? offset + limit : null,
        };
      },
    );
  }

  private loadGeography(
    kind: Geography,
    { offset, limit }: { offset: number; limit: number },
  ) {
    switch (kind) {
      case "countries":
        return this.db
          .select()
          .from(countries)
          .where(eq(countries.active, true))
          .orderBy(asc(countries.name), asc(countries.id))
          .limit(limit)
          .offset(offset);
      case "states":
        return this.db
          .select({ region: regions })
          .from(regions)
          .innerJoin(countries, eq(regions.countryId, countries.id))
          .where(and(eq(countries.active, true), eq(regions.active, true)))
          .orderBy(
            asc(regions.displayOrder),
            asc(regions.name),
            asc(regions.id),
          )
          .limit(limit)
          .offset(offset)
          .then((rows) => rows.map((row) => row.region));
      case "categories":
        return this.db
          .select()
          .from(categories)
          .where(eq(categories.active, true))
          .orderBy(
            asc(categories.displayOrder),
            asc(categories.name),
            asc(categories.id),
          )
          .limit(limit)
          .offset(offset);
      case "cities":
        return this.db
          .select({ city: cities })
          .from(cities)
          .innerJoin(regions, eq(cities.regionId, regions.id))
          .innerJoin(countries, eq(cities.countryId, countries.id))
          .where(
            and(
              eq(cities.active, true),
              eq(regions.active, true),
              eq(countries.active, true),
            ),
          )
          .orderBy(
            desc(cities.featured),
            asc(cities.displayOrder),
            asc(cities.name),
            asc(cities.id),
          )
          .limit(limit)
          .offset(offset)
          .then((rows) => rows.map((row) => row.city));
    }
  }

  city(slug: string) {
    return this.cache.read(`geo:city:${slug}`, GEOGRAPHY_TTL, async () => {
      const [row] = await this.db
        .select({ city: cities })
        .from(cities)
        .innerJoin(regions, eq(cities.regionId, regions.id))
        .innerJoin(countries, eq(cities.countryId, countries.id))
        .where(
          and(
            eq(cities.slug, slug),
            eq(cities.active, true),
            eq(regions.active, true),
            eq(countries.active, true),
          ),
        )
        .limit(1);
      return { city: row?.city ?? null };
    });
  }

  invalidate() {
    this.cache.clear();
  }

  async ready() {
    const expected = [
      "places",
      "place_images",
      "cities",
      "regions",
      "countries",
      "place_categories",
    ];
    const tables = await this.db
      .select({ name: sql<string>`tablename` })
      .from(sql`pg_catalog.pg_tables`)
      .where(
        and(
          sql`schemaname = current_schema()`,
          inArray(sql`tablename`, expected),
        ),
      );
    return tables.length === expected.length;
  }
}
