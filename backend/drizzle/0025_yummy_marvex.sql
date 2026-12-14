CREATE TABLE "board_member_permission_overrides" (
	"board_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"permission" text NOT NULL,
	"allowed" boolean NOT NULL,
	"updated_by" uuid NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "board_member_permission_overrides_board_id_user_id_permission_pk" PRIMARY KEY("board_id","user_id","permission"),
	CONSTRAINT "board_member_permission_overrides_permission_check" CHECK ("board_member_permission_overrides"."permission" IN ('EDIT_BOARD_CONTENT'))
);
--> statement-breakpoint
ALTER TABLE "board_member_permission_overrides" ADD CONSTRAINT "board_member_permission_overrides_board_id_boards_id_fk" FOREIGN KEY ("board_id") REFERENCES "public"."boards"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_member_permission_overrides" ADD CONSTRAINT "board_member_permission_overrides_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_member_permission_overrides" ADD CONSTRAINT "board_member_permission_overrides_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_member_permission_overrides" ADD CONSTRAINT "board_member_permission_overrides_member_fk" FOREIGN KEY ("board_id","user_id") REFERENCES "public"."board_members"("board_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "board_member_permission_overrides_updated_by_idx" ON "board_member_permission_overrides" USING btree ("updated_by");