CREATE TABLE "board_checklist_groups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"board_id" uuid NOT NULL,
	"title" text NOT NULL,
	"visibility" text DEFAULT 'SHARED' NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "board_checklist_groups_visibility_check" CHECK ("board_checklist_groups"."visibility" IN ('SHARED', 'PRIVATE'))
);
--> statement-breakpoint
CREATE TABLE "board_checklist_tasks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_id" uuid NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"assigned_to" uuid,
	"due_at" timestamp with time zone,
	"priority" text DEFAULT 'NORMAL' NOT NULL,
	"completed" boolean DEFAULT false NOT NULL,
	"completed_at" timestamp with time zone,
	"completed_by" uuid,
	"position" integer DEFAULT 0 NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "board_checklist_tasks_priority_check" CHECK ("board_checklist_tasks"."priority" IN ('LOW', 'NORMAL', 'HIGH'))
);
--> statement-breakpoint
ALTER TABLE "board_checklist_groups" ADD CONSTRAINT "board_checklist_groups_board_id_boards_id_fk" FOREIGN KEY ("board_id") REFERENCES "public"."boards"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_checklist_groups" ADD CONSTRAINT "board_checklist_groups_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_checklist_tasks" ADD CONSTRAINT "board_checklist_tasks_group_id_board_checklist_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."board_checklist_groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_checklist_tasks" ADD CONSTRAINT "board_checklist_tasks_assigned_to_users_id_fk" FOREIGN KEY ("assigned_to") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_checklist_tasks" ADD CONSTRAINT "board_checklist_tasks_completed_by_users_id_fk" FOREIGN KEY ("completed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_checklist_tasks" ADD CONSTRAINT "board_checklist_tasks_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "board_checklist_groups_board_position_idx" ON "board_checklist_groups" USING btree ("board_id","position");--> statement-breakpoint
CREATE INDEX "board_checklist_groups_creator_idx" ON "board_checklist_groups" USING btree ("board_id","created_by");--> statement-breakpoint
CREATE INDEX "board_checklist_tasks_group_position_idx" ON "board_checklist_tasks" USING btree ("group_id","position");--> statement-breakpoint
CREATE INDEX "board_checklist_tasks_assigned_due_idx" ON "board_checklist_tasks" USING btree ("assigned_to","due_at");