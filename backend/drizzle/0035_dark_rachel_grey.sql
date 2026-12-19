CREATE TYPE "public"."experience_audience" AS ENUM('PUBLIC', 'FOLLOWERS');--> statement-breakpoint
CREATE TYPE "public"."experience_status" AS ENUM('PUBLISHED', 'HIDDEN', 'REMOVED');--> statement-breakpoint
CREATE TABLE "experience_media" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" uuid NOT NULL,
	"experience_id" uuid,
	"url" text NOT NULL,
	"storage_key" text,
	"mime_type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "experiences" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"author_id" uuid NOT NULL,
	"place_id" text NOT NULL,
	"place_source" text DEFAULT 'catalog' NOT NULL,
	"place" jsonb NOT NULL,
	"caption" text DEFAULT '' NOT NULL,
	"audience" "experience_audience" DEFAULT 'PUBLIC' NOT NULL,
	"status" "experience_status" DEFAULT 'PUBLISHED' NOT NULL,
	"idempotency_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "experience_media" ADD CONSTRAINT "experience_media_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "experience_media" ADD CONSTRAINT "experience_media_experience_id_experiences_id_fk" FOREIGN KEY ("experience_id") REFERENCES "public"."experiences"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "experiences" ADD CONSTRAINT "experiences_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "experience_media_experience_idx" ON "experience_media" USING btree ("experience_id","position");--> statement-breakpoint
CREATE INDEX "experience_media_owner_idx" ON "experience_media" USING btree ("owner_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "experiences_author_idempotency_idx" ON "experiences" USING btree ("author_id","idempotency_key");--> statement-breakpoint
CREATE INDEX "experiences_feed_idx" ON "experiences" USING btree ("created_at","id");--> statement-breakpoint
CREATE INDEX "experiences_author_idx" ON "experiences" USING btree ("author_id","created_at");--> statement-breakpoint
CREATE INDEX "experiences_place_idx" ON "experiences" USING btree ("place_id");