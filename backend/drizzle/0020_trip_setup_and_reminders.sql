ALTER TYPE "public"."notification_type" ADD VALUE 'TRIP_REMINDER';--> statement-breakpoint
ALTER TABLE "boards" ADD COLUMN "cover_credit" jsonb;--> statement-breakpoint
ALTER TABLE "boards" ADD COLUMN "currency" text DEFAULT 'INR' NOT NULL;--> statement-breakpoint
ALTER TABLE "boards" ADD COLUMN "reminder_days" integer;--> statement-breakpoint
ALTER TABLE "boards" ADD COLUMN "reminder_sent_for" date;