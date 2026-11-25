ALTER TABLE "board_items" ADD COLUMN "canvas_w" double precision;--> statement-breakpoint
ALTER TABLE "board_items" ADD COLUMN "canvas_h" double precision;--> statement-breakpoint
ALTER TABLE "board_items" ADD COLUMN "rotation" double precision DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "board_items" ADD COLUMN "z_index" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "board_sections" ADD COLUMN "canvas_x" double precision;--> statement-breakpoint
ALTER TABLE "board_sections" ADD COLUMN "canvas_y" double precision;--> statement-breakpoint
ALTER TABLE "board_sections" ADD COLUMN "canvas_w" double precision;--> statement-breakpoint
ALTER TABLE "board_sections" ADD COLUMN "canvas_h" double precision;