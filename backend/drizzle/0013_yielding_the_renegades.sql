CREATE TYPE "public"."board_invite_role" AS ENUM('EDITOR', 'VIEWER');--> statement-breakpoint
CREATE TABLE "board_invitations" (
	"board_id" uuid NOT NULL,
	"email" text NOT NULL,
	"role" "board_invite_role" NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"accepted_at" timestamp with time zone,
	CONSTRAINT "board_invitations_board_id_email_pk" PRIMARY KEY("board_id","email"),
	CONSTRAINT "board_invitations_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
ALTER TABLE "board_invitations" ADD CONSTRAINT "board_invitations_board_id_boards_id_fk" FOREIGN KEY ("board_id") REFERENCES "public"."boards"("id") ON DELETE cascade ON UPDATE no action;