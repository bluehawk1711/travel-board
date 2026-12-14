CREATE TYPE "public"."experience_type" AS ENUM('TRIP', 'HANGOUT', 'DATE', 'HIKING', 'NIGHT_OUT', 'CUSTOM');--> statement-breakpoint
ALTER TABLE "boards" ALTER COLUMN "board_type" SET DEFAULT 'ITINERARY';--> statement-breakpoint
ALTER TABLE "boards" ADD COLUMN "experience_type" "experience_type" DEFAULT 'TRIP' NOT NULL;--> statement-breakpoint
ALTER TABLE "boards" ADD COLUMN "activity_preferences" jsonb DEFAULT '[]'::jsonb NOT NULL;