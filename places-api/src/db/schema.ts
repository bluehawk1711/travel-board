import { relations, sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  check,
  date,
  doublePrecision,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const countries = pgTable("countries", {
  id: uuid().defaultRandom().primaryKey(),
  name: text().notNull(),
  isoCode: text("iso_code").notNull().unique(),
  slug: text().notNull().unique(),
  coverImageUrl: text("cover_image_url"),
  active: boolean().notNull().default(true),
});

export const regions = pgTable(
  "regions",
  {
    id: uuid().defaultRandom().primaryKey(),
    countryId: uuid("country_id")
      .notNull()
      .references(() => countries.id),
    name: text().notNull(),
    slug: text().notNull(),
    description: text(),
    coverImageUrl: text("cover_image_url"),
    active: boolean().notNull().default(true),
    displayOrder: integer("display_order").notNull().default(0),
  },
  (table) => [
    unique().on(table.countryId, table.slug),
    unique().on(table.id, table.countryId),
    index("region_name_search_idx").using(
      "gin",
      sql`lower(${table.name}) gin_trgm_ops`,
    ),
  ],
);

export const cities = pgTable(
  "cities",
  {
    id: uuid().defaultRandom().primaryKey(),
    regionId: uuid("region_id").notNull(),
    countryId: uuid("country_id").notNull(),
    name: text().notNull(),
    slug: text().notNull().unique(),
    description: text(),
    latitude: doublePrecision().notNull(),
    longitude: doublePrecision().notNull(),
    coverImageUrl: text("cover_image_url"),
    featured: boolean().notNull().default(false),
    active: boolean().notNull().default(true),
    displayOrder: integer("display_order").notNull().default(0),
  },
  (table) => [
    foreignKey({
      columns: [table.regionId, table.countryId],
      foreignColumns: [regions.id, regions.countryId],
    }),
    unique().on(table.id, table.regionId, table.countryId),
    check(
      "city_coordinate_range",
      sql`${table.latitude} between -90 and 90 and ${table.longitude} between -180 and 180`,
    ),
    index("city_name_search_idx").using(
      "gin",
      sql`lower(${table.name}) gin_trgm_ops`,
    ),
  ],
);

export const categories = pgTable("place_categories", {
  id: uuid().defaultRandom().primaryKey(),
  parentId: uuid("parent_id").references((): AnyPgColumn => categories.id),
  name: text().notNull(),
  slug: text().notNull().unique(),
  description: text(),
  icon: text(),
  color: text(),
  active: boolean().notNull().default(true),
  displayOrder: integer("display_order").notNull().default(0),
});

export const places = pgTable(
  "places",
  {
    id: uuid().defaultRandom().primaryKey(),
    name: text().notNull(),
    slug: text().notNull().unique(),
    shortDescription: text("short_description"),
    description: text(),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => categories.id),
    cityId: uuid("city_id").notNull(),
    regionId: uuid("region_id").notNull(),
    countryId: uuid("country_id").notNull(),
    latitude: doublePrecision().notNull(),
    longitude: doublePrecision().notNull(),
    formattedAddress: text("formatted_address"),
    primaryImageUrl: text("primary_image_url"),
    wikidataId: text("wikidata_id").unique(),
    overtureId: text("overture_id").unique(),
    sourceUrl: text("source_url"),
    featured: boolean().notNull().default(false),
    published: boolean().notNull().default(false),
    searchAliases: text("search_aliases").notNull().default(""),
    tags: text("tags").notNull().default(""),
    openingHours: text("opening_hours"),
    importMetadata: jsonb("import_metadata").$type<Record<string, unknown>>(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.cityId, table.regionId, table.countryId],
      foreignColumns: [cities.id, cities.regionId, cities.countryId],
    }),
    check(
      "place_coordinate_range",
      sql`${table.latitude} between -90 and 90 and ${table.longitude} between -180 and 180`,
    ),
    index("place_name_search_idx").using(
      "gin",
      sql`lower(${table.name}) gin_trgm_ops`,
    ),
    index("place_alias_search_idx").using(
      "gin",
      sql`lower(${table.searchAliases}) gin_trgm_ops`,
    ),
    index("place_coordinates_idx")
      .on(table.latitude, table.longitude)
      .where(sql`${table.published}`),
    index("place_geo_idx").on(table.countryId, table.regionId, table.cityId),
    index("place_category_idx").on(table.categoryId),
  ],
);

export const placeImages = pgTable(
  "place_images",
  {
    id: uuid().defaultRandom().primaryKey(),
    placeId: uuid("place_id")
      .notNull()
      .references(() => places.id, { onDelete: "cascade" }),
    storageKey: text("storage_key").notNull(),
    publicUrl: text("public_url").notNull(),
    sourceUrl: text("source_url").notNull(),
    creator: text().notNull(),
    licenseId: text("license_id").notNull(),
    licenseUrl: text("license_url").notNull(),
    attribution: text().notNull(),
    width: integer().notNull(),
    height: integer().notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    primary: boolean("is_primary").notNull().default(false),
  },
  (table) => [
    unique().on(table.placeId, table.storageKey),
    uniqueIndex("place_primary_image_idx")
      .on(table.placeId)
      .where(sql`${table.primary}`),
    check(
      "photo_dimensions_positive",
      sql`${table.width} > 0 and ${table.height} > 0 and ${table.sizeBytes} > 0`,
    ),
  ],
);

export const placeRelations = relations(places, ({ one, many }) => ({
  city: one(cities, { fields: [places.cityId], references: [cities.id] }),
  region: one(regions, { fields: [places.regionId], references: [regions.id] }),
  country: one(countries, {
    fields: [places.countryId],
    references: [countries.id],
  }),
  category: one(categories, {
    fields: [places.categoryId],
    references: [categories.id],
  }),
  images: many(placeImages),
}));

export const placeImageRelations = relations(placeImages, ({ one }) => ({
  place: one(places, {
    fields: [placeImages.placeId],
    references: [places.id],
  }),
}));

export const catalogActions = pgTable(
  "catalog_admin_actions",
  {
    id: uuid().defaultRandom().primaryKey(),
    actorId: uuid("actor_id").notNull(),
    targetId: uuid("target_id").notNull(),
    resource: text().notNull(),
    action: text().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("catalog_admin_actions_created_idx").on(table.createdAt, table.id),
  ],
);

export const providerMonthlyUsage = pgTable(
  "provider_monthly_usage",
  {
    provider: text().notNull(),
    monthStart: date("month_start").notNull(),
    requestCount: integer("request_count").notNull().default(0),
    dayStart: date("day_start").notNull(),
    dailyRequestCount: integer("daily_request_count").notNull().default(0),
    operationCounts: jsonb("operation_counts")
      .$type<Record<string, number>>()
      .notNull()
      .default({}),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.provider, table.monthStart] })],
);

export const providerUserMonthlyUsage = pgTable(
  "provider_user_monthly_usage",
  {
    provider: text().notNull(),
    userId: text("user_id").notNull(),
    monthStart: date("month_start").notNull(),
    dayStart: date("day_start").notNull(),
    requestCount: integer("request_count").notNull().default(0),
    dailyRequestCount: integer("daily_request_count").notNull().default(0),
    operationCounts: jsonb("operation_counts")
      .$type<Record<string, number>>()
      .notNull()
      .default({}),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({
      columns: [table.provider, table.userId, table.monthStart],
    }),
    index("provider_user_monthly_usage_month_idx").on(table.monthStart),
  ],
);

export type Country = typeof countries.$inferSelect;
export type NewCountry = typeof countries.$inferInsert;
export type Region = typeof regions.$inferSelect;
export type NewRegion = typeof regions.$inferInsert;
export type City = typeof cities.$inferSelect;
export type NewCity = typeof cities.$inferInsert;
export type Category = typeof categories.$inferSelect;
export type NewCategory = typeof categories.$inferInsert;
export type Place = typeof places.$inferSelect;
export type NewPlace = typeof places.$inferInsert;
export type PlaceImage = typeof placeImages.$inferSelect;
export type NewPlaceImage = typeof placeImages.$inferInsert;
