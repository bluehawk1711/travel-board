CREATE TABLE "board_notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"board_id" uuid NOT NULL,
	"title" text NOT NULL,
	"content" text NOT NULL,
	"visibility" text DEFAULT 'SHARED' NOT NULL,
	"related_item_id" uuid,
	"section_id" uuid,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "board_notes_visibility_check" CHECK ("board_notes"."visibility" IN ('SHARED', 'PRIVATE'))
);
--> statement-breakpoint
ALTER TABLE "board_notes" ADD CONSTRAINT "board_notes_board_id_boards_id_fk" FOREIGN KEY ("board_id") REFERENCES "public"."boards"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_notes" ADD CONSTRAINT "board_notes_related_item_id_board_items_id_fk" FOREIGN KEY ("related_item_id") REFERENCES "public"."board_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_notes" ADD CONSTRAINT "board_notes_section_id_board_sections_id_fk" FOREIGN KEY ("section_id") REFERENCES "public"."board_sections"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_notes" ADD CONSTRAINT "board_notes_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "board_notes_board_updated_idx" ON "board_notes" USING btree ("board_id","updated_at");--> statement-breakpoint
CREATE INDEX "board_notes_creator_idx" ON "board_notes" USING btree ("board_id","created_by");--> statement-breakpoint
CREATE INDEX "board_notes_related_item_idx" ON "board_notes" USING btree ("related_item_id");--> statement-breakpoint
CREATE INDEX "board_notes_section_idx" ON "board_notes" USING btree ("section_id");