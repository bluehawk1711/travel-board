ALTER TABLE "board_member_permission_overrides" DROP CONSTRAINT "board_member_permission_overrides_updated_by_users_id_fk";
--> statement-breakpoint
ALTER TABLE "board_member_permission_overrides" ALTER COLUMN "updated_by" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "board_member_permission_overrides" ADD CONSTRAINT "board_member_permission_overrides_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;