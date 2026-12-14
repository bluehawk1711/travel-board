ALTER TABLE "users" ADD COLUMN "onboarding_plan" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "onboarding_interests" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "onboarding_completed_at" timestamp with time zone;