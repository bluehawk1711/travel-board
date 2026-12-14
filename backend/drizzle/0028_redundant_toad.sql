ALTER TYPE "public"."notification_type" ADD VALUE 'BOARD_ANNOUNCEMENT';--> statement-breakpoint
CREATE TABLE "board_announcement_reads" (
	"announcement_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"read_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "board_announcement_reads_announcement_id_user_id_pk" PRIMARY KEY("announcement_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "board_announcements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"board_id" uuid NOT NULL,
	"title" text NOT NULL,
	"content" text NOT NULL,
	"pinned" boolean DEFAULT false NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "board_announcement_reads" ADD CONSTRAINT "board_announcement_reads_announcement_id_board_announcements_id_fk" FOREIGN KEY ("announcement_id") REFERENCES "public"."board_announcements"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_announcement_reads" ADD CONSTRAINT "board_announcement_reads_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_announcements" ADD CONSTRAINT "board_announcements_board_id_boards_id_fk" FOREIGN KEY ("board_id") REFERENCES "public"."boards"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_announcements" ADD CONSTRAINT "board_announcements_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "board_announcement_reads_user_idx" ON "board_announcement_reads" USING btree ("user_id","read_at");--> statement-breakpoint
CREATE INDEX "board_announcements_board_created_idx" ON "board_announcements" USING btree ("board_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "board_announcements_single_pin_idx" ON "board_announcements" USING btree ("board_id") WHERE "board_announcements"."pinned";