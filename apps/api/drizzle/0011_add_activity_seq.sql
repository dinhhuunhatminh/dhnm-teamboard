DROP INDEX "task_activities_task_idx";--> statement-breakpoint
DROP INDEX "task_activities_workspace_idx";--> statement-breakpoint
ALTER TABLE "task_activities" ADD COLUMN "seq" bigint NOT NULL GENERATED ALWAYS AS IDENTITY (sequence name "task_activities_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1);--> statement-breakpoint
CREATE INDEX "task_activities_task_idx" ON "task_activities" USING btree ("task_id","seq" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "task_activities_workspace_idx" ON "task_activities" USING btree ("workspace_id","seq" DESC NULLS LAST);