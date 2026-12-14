CREATE TABLE "board_notification_settings" (
	"board_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"muted" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "board_notification_settings_board_id_user_id_pk" PRIMARY KEY("board_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "board_notification_settings" ADD CONSTRAINT "board_notification_settings_board_id_user_id_board_members_board_id_user_id_fk" FOREIGN KEY ("board_id","user_id") REFERENCES "public"."board_members"("board_id","user_id") ON DELETE cascade ON UPDATE no action;