CREATE TABLE "chat_poll_votes" (
	"message_id" bigint NOT NULL,
	"user_id" uuid NOT NULL,
	"option_index" integer NOT NULL,
	CONSTRAINT "chat_poll_votes_message_id_user_id_pk" PRIMARY KEY("message_id","user_id"),
	CONSTRAINT "chat_poll_option_range" CHECK ("chat_poll_votes"."option_index" between 0 and 5)
);
--> statement-breakpoint
CREATE TABLE "collaboration_invitations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"board_id" uuid,
	"conversation_id" uuid,
	"inviter_id" uuid NOT NULL,
	"recipient_id" uuid NOT NULL,
	"role" "board_invite_role",
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "collaboration_invitation_target" CHECK (
      ("collaboration_invitations"."board_id" is not null and "collaboration_invitations"."conversation_id" is null and "collaboration_invitations"."role" is not null)
      or ("collaboration_invitations"."conversation_id" is not null and "collaboration_invitations"."board_id" is null and "collaboration_invitations"."role" is null)
    )
);
--> statement-breakpoint
ALTER TABLE "boards" ADD COLUMN "completed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "poll_options" jsonb;--> statement-breakpoint
ALTER TABLE "chat_poll_votes" ADD CONSTRAINT "chat_poll_votes_message_id_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."messages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_poll_votes" ADD CONSTRAINT "chat_poll_votes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "collaboration_invitations" ADD CONSTRAINT "collaboration_invitations_board_id_boards_id_fk" FOREIGN KEY ("board_id") REFERENCES "public"."boards"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "collaboration_invitations" ADD CONSTRAINT "collaboration_invitations_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "collaboration_invitations" ADD CONSTRAINT "collaboration_invitations_inviter_id_users_id_fk" FOREIGN KEY ("inviter_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "collaboration_invitations" ADD CONSTRAINT "collaboration_invitations_recipient_id_users_id_fk" FOREIGN KEY ("recipient_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "chat_poll_votes_user_idx" ON "chat_poll_votes" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "collaboration_board_recipient_idx" ON "collaboration_invitations" USING btree ("board_id","recipient_id");--> statement-breakpoint
CREATE UNIQUE INDEX "collaboration_group_recipient_idx" ON "collaboration_invitations" USING btree ("conversation_id","recipient_id");--> statement-breakpoint
CREATE INDEX "collaboration_recipient_idx" ON "collaboration_invitations" USING btree ("recipient_id","expires_at");--> statement-breakpoint
CREATE INDEX "collaboration_inviter_idx" ON "collaboration_invitations" USING btree ("inviter_id");--> statement-breakpoint
CREATE UNIQUE INDEX "conversations_board_room_idx" ON "conversations" USING btree ("board_id") WHERE "conversations"."type" = 'BOARD';--> statement-breakpoint
INSERT INTO "conversations" ("type", "board_id", "created_by", "created_at", "updated_at")
SELECT 'BOARD', b."id", b."owner_id", b."created_at", b."created_at"
FROM "boards" b
WHERE NOT EXISTS (
  SELECT 1 FROM "conversations" c WHERE c."board_id" = b."id" AND c."type" = 'BOARD'
)
ON CONFLICT DO NOTHING;--> statement-breakpoint
INSERT INTO "conversation_members" ("conversation_id", "user_id")
SELECT c."id", b."owner_id"
FROM "conversations" c JOIN "boards" b ON b."id" = c."board_id"
WHERE c."type" = 'BOARD'
UNION
SELECT c."id", m."user_id"
FROM "conversations" c JOIN "board_members" m ON m."board_id" = c."board_id"
WHERE c."type" = 'BOARD'
ON CONFLICT DO NOTHING;
