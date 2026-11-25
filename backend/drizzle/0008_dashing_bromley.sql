ALTER TYPE "public"."board_item_type" ADD VALUE 'RESERVATION';--> statement-breakpoint
ALTER TYPE "public"."board_item_type" ADD VALUE 'EXPENSE';--> statement-breakpoint
ALTER TYPE "public"."board_item_type" ADD VALUE 'CHECKLIST';--> statement-breakpoint
ALTER TABLE "board_items" ADD COLUMN "start_time" text;--> statement-breakpoint
ALTER TABLE "board_items" ADD COLUMN "metadata" jsonb;--> statement-breakpoint
ALTER TABLE "board_sections" ADD COLUMN "color" text;