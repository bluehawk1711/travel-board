CREATE TABLE "board_categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"icon" text,
	"color" text,
	"display_order" integer DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "board_categories_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
ALTER TABLE "boards" ADD COLUMN "category_id" uuid;--> statement-breakpoint
CREATE INDEX "board_categories_active_order_idx" ON "board_categories" USING btree ("active","display_order");--> statement-breakpoint
ALTER TABLE "boards" ADD CONSTRAINT "boards_category_id_board_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."board_categories"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "boards_category_id_idx" ON "boards" USING btree ("category_id");--> statement-breakpoint
INSERT INTO "board_categories" ("slug", "name", "description", "icon", "color", "display_order") VALUES
	('beach', 'Beach', 'Coastal escapes, islands and slow days by the water', 'waves', '#4e7268', 10),
	('city-break', 'City break', 'Short city trips built around food, art and neighbourhoods', 'building-2', '#e58b68', 20),
	('mountains', 'Mountains', 'Hiking, alpine villages and high-altitude viewpoints', 'mountain', '#7a8f7a', 30),
	('food-drink', 'Food & drink', 'Market crawls, tasting menus and local specialties', 'utensils-crossed', '#b98336', 40),
	('road-trip', 'Road trip', 'Multi-stop drives with scenic routes and roadside finds', 'car', '#c9714f', 50),
	('culture', 'Culture & history', 'Museums, ruins, architecture and living traditions', 'landmark', '#6b6660', 60),
	('nature', 'Nature & outdoors', 'Parks, trails, wildlife and quiet landscapes', 'trees', '#5f7a62', 70),
	('family', 'Family', 'Trips planned around children and mixed-age groups', 'users', '#a9542f', 80)
ON CONFLICT ("slug") DO NOTHING;
