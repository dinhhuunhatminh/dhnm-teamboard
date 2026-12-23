CREATE TABLE "tasks" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"title" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'todo' NOT NULL,
	"created_by" uuid NOT NULL,
	"assignee_user_id" uuid,
	"due_date" date,
	"archived_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tasks_title_length" CHECK (char_length("tasks"."title") between 1 and 120),
	CONSTRAINT "tasks_title_trimmed" CHECK ("tasks"."title" = btrim("tasks"."title")),
	CONSTRAINT "tasks_description_length" CHECK (char_length("tasks"."description") <= 5000),
	CONSTRAINT "tasks_status_valid" CHECK ("tasks"."status" in ('todo', 'in_progress', 'done')),
	CONSTRAINT "tasks_version_positive" CHECK ("tasks"."version" > 0)
);
--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_project_workspace_fk" FOREIGN KEY ("project_id","workspace_id") REFERENCES "public"."projects"("id","workspace_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_assignee_membership_fk" FOREIGN KEY ("workspace_id","assignee_user_id") REFERENCES "public"."memberships"("workspace_id","user_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tasks_project_workspace_idx" ON "tasks" USING btree ("project_id","workspace_id");--> statement-breakpoint
CREATE INDEX "tasks_workspace_assignee_idx" ON "tasks" USING btree ("workspace_id","assignee_user_id") WHERE "tasks"."assignee_user_id" is not null;--> statement-breakpoint
CREATE INDEX "tasks_project_active_idx" ON "tasks" USING btree ("workspace_id","project_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST) WHERE "tasks"."archived_at" is null;--> statement-breakpoint
CREATE INDEX "tasks_assignee_active_idx" ON "tasks" USING btree ("workspace_id","assignee_user_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST) WHERE "tasks"."archived_at" is null and "tasks"."assignee_user_id" is not null;