CREATE TABLE "board_budgets" (
	"board_id" uuid PRIMARY KEY NOT NULL,
	"currency" text NOT NULL,
	"limit_minor" integer,
	"daily_limit_minor" integer,
	"category_limits" jsonb NOT NULL,
	"traveler_count" integer
);
--> statement-breakpoint
CREATE TABLE "board_expenses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"board_id" uuid NOT NULL,
	"title" text NOT NULL,
	"amount_minor" integer NOT NULL,
	"currency" text NOT NULL,
	"base_amount_minor" integer NOT NULL,
	"exchange_rate" text,
	"converted_at" timestamp with time zone,
	"category" text NOT NULL,
	"date" date NOT NULL,
	"section_id" uuid,
	"item_id" uuid,
	"paid_by" uuid,
	"shares" jsonb NOT NULL,
	"status" text NOT NULL,
	"notes" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "board_expenses_amount_check" CHECK ("board_expenses"."amount_minor" > 0 and "board_expenses"."base_amount_minor" > 0),
	CONSTRAINT "board_expenses_status_check" CHECK ("board_expenses"."status" in ('planned', 'actual'))
);
--> statement-breakpoint
CREATE TABLE "board_itineraries" (
	"board_id" uuid PRIMARY KEY NOT NULL,
	"revision" integer NOT NULL,
	"source_revision" text NOT NULL,
	"settings" jsonb NOT NULL,
	"plan" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "board_itinerary_shares" (
	"board_id" uuid PRIMARY KEY NOT NULL,
	"token_hash" text NOT NULL,
	"presentation" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "board_itinerary_shares_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
ALTER TABLE "board_items" ADD COLUMN "visit" jsonb;--> statement-breakpoint
ALTER TABLE "board_sections" ADD COLUMN "is_unscheduled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "board_sections" ADD COLUMN "notes" text;--> statement-breakpoint
ALTER TABLE "board_sections" ADD COLUMN "accommodation" text;--> statement-breakpoint
ALTER TABLE "board_budgets" ADD CONSTRAINT "board_budgets_board_id_boards_id_fk" FOREIGN KEY ("board_id") REFERENCES "public"."boards"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_expenses" ADD CONSTRAINT "board_expenses_board_id_boards_id_fk" FOREIGN KEY ("board_id") REFERENCES "public"."boards"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_expenses" ADD CONSTRAINT "board_expenses_section_id_board_sections_id_fk" FOREIGN KEY ("section_id") REFERENCES "public"."board_sections"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_expenses" ADD CONSTRAINT "board_expenses_item_id_board_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."board_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_expenses" ADD CONSTRAINT "board_expenses_paid_by_users_id_fk" FOREIGN KEY ("paid_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_expenses" ADD CONSTRAINT "board_expenses_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_itineraries" ADD CONSTRAINT "board_itineraries_board_id_boards_id_fk" FOREIGN KEY ("board_id") REFERENCES "public"."boards"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_itinerary_shares" ADD CONSTRAINT "board_itinerary_shares_board_id_boards_id_fk" FOREIGN KEY ("board_id") REFERENCES "public"."boards"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "board_expenses_board_date_idx" ON "board_expenses" USING btree ("board_id","date");--> statement-breakpoint
CREATE INDEX "board_expenses_section_idx" ON "board_expenses" USING btree ("section_id");--> statement-breakpoint
CREATE INDEX "board_expenses_item_idx" ON "board_expenses" USING btree ("item_id");--> statement-breakpoint
CREATE UNIQUE INDEX "board_sections_unscheduled_idx" ON "board_sections" USING btree ("board_id") WHERE "board_sections"."is_unscheduled";
--> statement-breakpoint
-- Preserve existing groups. Only fill missing dates within supported trip ranges.
WITH dated AS (
	SELECT b.id, b.end_date - b.start_date + 1 AS days,
		count(s.id)::integer AS existing, coalesce(max(s.position), -1) AS last_position
	FROM boards b
	LEFT JOIN board_sections s ON s.board_id = b.id
	WHERE b.board_type = 'ITINERARY' AND b.end_date - b.start_date BETWEEN 0 AND 59
	GROUP BY b.id
)
INSERT INTO board_sections (board_id, title, position)
SELECT dated.id, 'Day ' || (dated.existing + offset_day), dated.last_position + offset_day
FROM dated CROSS JOIN LATERAL generate_series(1, dated.days - dated.existing) offset_day;
--> statement-breakpoint
-- Snapshot existing itinerary layouts while keeping every explicit canvas coordinate.
WITH ranked AS (
	SELECT i.id, row_number() OVER (
		PARTITION BY i.board_id ORDER BY s.position, s.id, i.position, i.id
	) - 1 AS slot
	FROM board_items i
	JOIN board_sections s ON i.section_id = s.id
	JOIN boards b ON i.board_id = b.id
	WHERE i.type IN ('PLACE', 'RESTAURANT', 'HOTEL', 'ACTIVITY') AND b.board_type = 'ITINERARY'
)
UPDATE board_items i
SET canvas_x = coalesce(i.canvas_x, (ranked.slot % 3) * 294),
	canvas_y = coalesce(i.canvas_y, least(49000, (ranked.slot / 3) * 224))
FROM ranked WHERE i.id = ranked.id AND (i.canvas_x IS NULL OR i.canvas_y IS NULL);
