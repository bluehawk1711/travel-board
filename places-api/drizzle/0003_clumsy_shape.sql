CREATE TABLE "provider_monthly_usage" (
	"provider" text NOT NULL,
	"month_start" date NOT NULL,
	"request_count" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "provider_monthly_usage_provider_month_start_pk" PRIMARY KEY("provider","month_start")
);
