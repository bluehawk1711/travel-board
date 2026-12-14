CREATE TYPE "public"."report_target_type" AS ENUM('BOARD', 'USER');--> statement-breakpoint
CREATE TABLE "saved_places" (
	"user_id" uuid NOT NULL,
	"place_id" uuid NOT NULL,
	"snapshot" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "saved_places_user_id_place_id_pk" PRIMARY KEY("user_id","place_id")
);
--> statement-breakpoint
CREATE TABLE "user_blocks" (
	"blocker_id" uuid NOT NULL,
	"blocked_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_blocks_blocker_id_blocked_user_id_pk" PRIMARY KEY("blocker_id","blocked_user_id"),
	CONSTRAINT "user_blocks_no_self_check" CHECK ("user_blocks"."blocker_id" <> "user_blocks"."blocked_user_id")
);
--> statement-breakpoint
DROP INDEX "board_reports_open_reporter_board_idx";--> statement-breakpoint
ALTER TABLE "board_reports" ADD COLUMN "report_type" "report_target_type" DEFAULT 'BOARD' NOT NULL;--> statement-breakpoint
ALTER TABLE "board_reports" ADD COLUMN "target_user_id" uuid;--> statement-breakpoint
ALTER TABLE "saved_places" ADD CONSTRAINT "saved_places_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_blocks" ADD CONSTRAINT "user_blocks_blocker_id_users_id_fk" FOREIGN KEY ("blocker_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_blocks" ADD CONSTRAINT "user_blocks_blocked_user_id_users_id_fk" FOREIGN KEY ("blocked_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "saved_places_user_created_idx" ON "saved_places" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "user_blocks_blocked_user_idx" ON "user_blocks" USING btree ("blocked_user_id");--> statement-breakpoint
ALTER TABLE "board_reports" ADD CONSTRAINT "board_reports_target_user_id_users_id_fk" FOREIGN KEY ("target_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "board_reports_open_reporter_user_idx" ON "board_reports" USING btree ("target_user_id","reporter_id") WHERE "board_reports"."report_type" = 'USER' AND "board_reports"."status" = 'OPEN';--> statement-breakpoint
CREATE UNIQUE INDEX "board_reports_open_reporter_board_idx" ON "board_reports" USING btree ("board_id","reporter_id") WHERE "board_reports"."report_type" = 'BOARD' AND "board_reports"."status" = 'OPEN';--> statement-breakpoint
ALTER TABLE "board_reports" ADD CONSTRAINT "board_reports_user_target_check" CHECK (("board_reports"."report_type" = 'BOARD' AND "board_reports"."target_user_id" IS NULL) OR ("board_reports"."report_type" = 'USER' AND "board_reports"."board_id" IS NULL));