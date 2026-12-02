CREATE TYPE "public"."board_report_reason" AS ENUM('SPAM', 'PRIVACY', 'INAPPROPRIATE', 'OTHER');--> statement-breakpoint
CREATE TYPE "public"."board_report_status" AS ENUM('OPEN', 'RESOLVED', 'DISMISSED');--> statement-breakpoint
CREATE TABLE "board_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"board_id" uuid,
	"reporter_id" uuid,
	"reason" "board_report_reason" NOT NULL,
	"details" text NOT NULL,
	"status" "board_report_status" DEFAULT 'OPEN' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone,
	"review_note" text
);
--> statement-breakpoint
ALTER TABLE "board_reports" ADD CONSTRAINT "board_reports_board_id_boards_id_fk" FOREIGN KEY ("board_id") REFERENCES "public"."boards"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_reports" ADD CONSTRAINT "board_reports_reporter_id_users_id_fk" FOREIGN KEY ("reporter_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_reports" ADD CONSTRAINT "board_reports_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "board_reports_open_reporter_board_idx" ON "board_reports" USING btree ("board_id","reporter_id") WHERE "board_reports"."status" = 'OPEN';--> statement-breakpoint
CREATE INDEX "board_reports_status_created_idx" ON "board_reports" USING btree ("status","created_at");