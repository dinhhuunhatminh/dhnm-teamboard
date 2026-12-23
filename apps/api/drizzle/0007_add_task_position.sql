ALTER TABLE "tasks" ADD COLUMN "position" double precision DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX "tasks_board_idx" ON "tasks" USING btree ("workspace_id","project_id","status","position","id") WHERE "tasks"."archived_at" is null;--> statement-breakpoint
-- Gán thứ tự ban đầu cho thẻ đã có: trong mỗi cột (project + status), cũ trước, cách nhau 1024.
UPDATE "tasks" SET "position" = ranked.rn * 1024
FROM (
	SELECT "id", row_number() OVER (PARTITION BY "project_id", "status" ORDER BY "created_at", "id") AS rn
	FROM "tasks"
) AS ranked
WHERE "tasks"."id" = ranked."id";
