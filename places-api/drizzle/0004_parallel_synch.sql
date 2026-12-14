CREATE TABLE "provider_user_monthly_usage" (
	"provider" text NOT NULL,
	"user_id" text NOT NULL,
	"month_start" date NOT NULL,
	"day_start" date NOT NULL,
	"request_count" integer DEFAULT 0 NOT NULL,
	"daily_request_count" integer DEFAULT 0 NOT NULL,
	"operation_counts" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "provider_user_monthly_usage_provider_user_id_month_start_pk" PRIMARY KEY("provider","user_id","month_start")
);
--> statement-breakpoint
ALTER TABLE "provider_monthly_usage" ADD COLUMN "day_start" date;--> statement-breakpoint
UPDATE "provider_monthly_usage" SET "day_start" = "month_start" WHERE "day_start" IS NULL;--> statement-breakpoint
ALTER TABLE "provider_monthly_usage" ALTER COLUMN "day_start" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "provider_monthly_usage" ADD COLUMN "daily_request_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "provider_monthly_usage" ADD COLUMN "operation_counts" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
CREATE INDEX "provider_user_monthly_usage_month_idx" ON "provider_user_monthly_usage" USING btree ("month_start");
