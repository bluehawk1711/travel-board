CREATE EXTENSION IF NOT EXISTS pg_trgm;--> statement-breakpoint
CREATE TABLE "place_categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"parent_id" uuid,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"description" text,
	"icon" text,
	"color" text,
	"active" boolean DEFAULT true NOT NULL,
	"display_order" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "place_categories_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "cities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"region_id" uuid NOT NULL,
	"country_id" uuid NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"description" text,
	"latitude" double precision NOT NULL,
	"longitude" double precision NOT NULL,
	"cover_image_url" text,
	"featured" boolean DEFAULT false NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"display_order" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "cities_slug_unique" UNIQUE("slug"),
	CONSTRAINT "cities_id_region_id_country_id_unique" UNIQUE("id","region_id","country_id"),
	CONSTRAINT "city_coordinate_range" CHECK ("cities"."latitude" between -90 and 90 and "cities"."longitude" between -180 and 180)
);
--> statement-breakpoint
CREATE TABLE "countries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"iso_code" text NOT NULL,
	"slug" text NOT NULL,
	"cover_image_url" text,
	"active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "countries_iso_code_unique" UNIQUE("iso_code"),
	CONSTRAINT "countries_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "place_images" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"place_id" uuid NOT NULL,
	"storage_key" text NOT NULL,
	"public_url" text NOT NULL,
	"source_url" text NOT NULL,
	"creator" text NOT NULL,
	"license_id" text NOT NULL,
	"license_url" text NOT NULL,
	"attribution" text NOT NULL,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	"size_bytes" integer NOT NULL,
	"is_primary" boolean DEFAULT false NOT NULL,
	CONSTRAINT "place_images_place_id_storage_key_unique" UNIQUE("place_id","storage_key"),
	CONSTRAINT "photo_dimensions_positive" CHECK ("place_images"."width" > 0 and "place_images"."height" > 0 and "place_images"."size_bytes" > 0)
);
--> statement-breakpoint
CREATE TABLE "places" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"short_description" text,
	"description" text,
	"category_id" uuid NOT NULL,
	"city_id" uuid NOT NULL,
	"region_id" uuid NOT NULL,
	"country_id" uuid NOT NULL,
	"latitude" double precision NOT NULL,
	"longitude" double precision NOT NULL,
	"formatted_address" text,
	"primary_image_url" text,
	"wikidata_id" text,
	"overture_id" text,
	"source_url" text,
	"featured" boolean DEFAULT false NOT NULL,
	"published" boolean DEFAULT false NOT NULL,
	"search_aliases" text DEFAULT '' NOT NULL,
	"import_metadata" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "places_slug_unique" UNIQUE("slug"),
	CONSTRAINT "places_wikidata_id_unique" UNIQUE("wikidata_id"),
	CONSTRAINT "places_overture_id_unique" UNIQUE("overture_id"),
	CONSTRAINT "place_coordinate_range" CHECK ("places"."latitude" between -90 and 90 and "places"."longitude" between -180 and 180)
);
--> statement-breakpoint
CREATE TABLE "regions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"country_id" uuid NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"description" text,
	"cover_image_url" text,
	"active" boolean DEFAULT true NOT NULL,
	"display_order" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "regions_country_id_slug_unique" UNIQUE("country_id","slug"),
	CONSTRAINT "regions_id_country_id_unique" UNIQUE("id","country_id")
);
--> statement-breakpoint
ALTER TABLE "place_categories" ADD CONSTRAINT "place_categories_parent_id_place_categories_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."place_categories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cities" ADD CONSTRAINT "cities_region_id_country_id_regions_id_country_id_fk" FOREIGN KEY ("region_id","country_id") REFERENCES "public"."regions"("id","country_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "place_images" ADD CONSTRAINT "place_images_place_id_places_id_fk" FOREIGN KEY ("place_id") REFERENCES "public"."places"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "places" ADD CONSTRAINT "places_category_id_place_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."place_categories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "places" ADD CONSTRAINT "places_city_id_region_id_country_id_cities_id_region_id_country_id_fk" FOREIGN KEY ("city_id","region_id","country_id") REFERENCES "public"."cities"("id","region_id","country_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "regions" ADD CONSTRAINT "regions_country_id_countries_id_fk" FOREIGN KEY ("country_id") REFERENCES "public"."countries"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "city_name_search_idx" ON "cities" USING gin (lower("name") gin_trgm_ops);--> statement-breakpoint
CREATE UNIQUE INDEX "place_primary_image_idx" ON "place_images" USING btree ("place_id") WHERE "place_images"."is_primary";--> statement-breakpoint
CREATE INDEX "place_name_search_idx" ON "places" USING gin (lower("name") gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "place_alias_search_idx" ON "places" USING gin (lower("search_aliases") gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "place_coordinates_idx" ON "places" USING btree ("latitude","longitude") WHERE "places"."published";--> statement-breakpoint
CREATE INDEX "place_geo_idx" ON "places" USING btree ("country_id","region_id","city_id");--> statement-breakpoint
CREATE INDEX "place_category_idx" ON "places" USING btree ("category_id");--> statement-breakpoint
CREATE INDEX "region_name_search_idx" ON "regions" USING gin (lower("name") gin_trgm_ops);
