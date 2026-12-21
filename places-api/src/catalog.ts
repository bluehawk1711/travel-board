import { and, asc, desc, eq, gte, inArray, lte, or, sql } from "drizzle-orm";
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

const SEARCH_TTL = 5 * 60_000;
const DETAILS_TTL = 30 * 60_000;
const GEOGRAPHY_TTL = 60 * 60_000;
const EARTH_RADIUS_METERS = 6_371_008.8;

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
    private readonly db: Pick<CatalogDatabase, "select">,
    private readonly wikipedia?: Pick<WikipediaGeoSearch, "photoForPlace">,
  ) {
    this.cache = new CatalogCache();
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
        items: rows.slice(0, limit),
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
