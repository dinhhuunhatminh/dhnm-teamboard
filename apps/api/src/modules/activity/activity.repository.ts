import { randomUUID } from 'node:crypto'
import { and, count, eq } from 'drizzle-orm'
import { newestFirst } from '../../db/order.js'
import type { DbExecutor } from '../../db/client.js'
import { taskActivities, tasks, users } from '../../db/schema/index.js'

// Chỉ chứa SQL. Quyền xem nằm ở activity.service.ts.
export type ActivityRow = {
  id: string
  type: string
  actorId: string
  actorEmail: string
  taskId: string
  taskTitle: string
  details: Record<string, string | null>
  createdAt: Date
}

export async function insertActivity(
  db: DbExecutor,
  input: { workspaceId: string; taskId: string; actorId: string; type: string; details?: Record<string, string | null> },
): Promise<void> {
  await db.insert(taskActivities).values({ id: randomUUID(), details: {}, ...input })
}

// Luôn nối tasks và lọc theo workspace_id; mới nhất trước theo số thứ tự tự tăng (seq).
async function list(
  db: DbExecutor,
  input: { workspaceId: string; taskId?: string; page: number; limit: number },
): Promise<{ items: ActivityRow[]; total: number }> {
  const where = and(
    eq(taskActivities.workspaceId, input.workspaceId),
    input.taskId ? eq(taskActivities.taskId, input.taskId) : undefined,
  )
  const items = await db
    .select({
      id: taskActivities.id,
      type: taskActivities.type,
      actorId: taskActivities.actorId,
      actorEmail: users.email,
      taskId: taskActivities.taskId,
      taskTitle: tasks.title,
      details: taskActivities.details,
      createdAt: taskActivities.createdAt,
    })
    .from(taskActivities)
    .innerJoin(tasks, eq(tasks.id, taskActivities.taskId))
    .innerJoin(users, eq(users.id, taskActivities.actorId))
    .where(where)
    .orderBy(newestFirst(taskActivities.seq))
    .limit(input.limit)
    .offset((input.page - 1) * input.limit)
  const [totalRow] = await db.select({ total: count() }).from(taskActivities).where(where)
  return { items, total: totalRow?.total ?? 0 }
}

export const listTaskActivities = (db: DbExecutor, input: { workspaceId: string; taskId: string; page: number; limit: number }) =>
  list(db, input)
export const listWorkspaceActivities = (db: DbExecutor, input: { workspaceId: string; page: number; limit: number }) =>
  list(db, input)
