import { randomUUID } from 'node:crypto'
import { and, asc, count, eq, isNull, sql } from 'drizzle-orm'
import type { DbExecutor } from '../../db/client.js'
import { taskComments, tasks, users } from '../../db/schema/index.js'

// Chỉ chứa SQL. Quyền và trạng thái lưu trữ nằm ở comments.service.ts.
export type CommentRow = {
  id: string
  taskId: string
  authorId: string
  authorEmail: string
  body: string
  editedAt: Date | null
  createdAt: Date
}

const columns = {
  id: taskComments.id,
  taskId: taskComments.taskId,
  authorId: taskComments.authorId,
  authorEmail: users.email,
  body: taskComments.body,
  editedAt: taskComments.editedAt,
  createdAt: taskComments.createdAt,
}

// Luôn nối tasks và lọc theo workspace_id: bình luận của task nhóm khác không bao giờ lọt vào kết quả.
function selectComments(db: DbExecutor) {
  return db
    .select(columns)
    .from(taskComments)
    .innerJoin(tasks, eq(tasks.id, taskComments.taskId))
    .innerJoin(users, eq(users.id, taskComments.authorId))
}

export async function listComments(
  db: DbExecutor,
  input: { workspaceId: string; taskId: string; page: number; limit: number },
): Promise<{ items: CommentRow[]; total: number }> {
  const where = and(
    eq(tasks.workspaceId, input.workspaceId),
    eq(taskComments.taskId, input.taskId),
    isNull(taskComments.deletedAt),
  )!
  const items = await selectComments(db)
    .where(where)
    .orderBy(asc(taskComments.createdAt), asc(taskComments.id))
    .limit(input.limit)
    .offset((input.page - 1) * input.limit)
  const [totalRow] = await db
    .select({ total: count() })
    .from(taskComments)
    .innerJoin(tasks, eq(tasks.id, taskComments.taskId))
    .where(where)
  return { items, total: totalRow?.total ?? 0 }
}

export async function findComment(
  db: DbExecutor,
  workspaceId: string,
  taskId: string,
  commentId: string,
): Promise<CommentRow | null> {
  const [row] = await selectComments(db)
    .where(
      and(
        eq(taskComments.id, commentId),
        eq(taskComments.taskId, taskId),
        eq(tasks.workspaceId, workspaceId),
        isNull(taskComments.deletedAt),
      ),
    )
    .limit(1)
  return row ?? null
}

export async function insertComment(
  db: DbExecutor,
  input: { taskId: string; authorId: string; body: string },
): Promise<string> {
  const [row] = await db
    .insert(taskComments)
    .values({ id: randomUUID(), ...input })
    .returning({ id: taskComments.id })
  return row!.id
}

export async function updateCommentBody(db: DbExecutor, commentId: string, body: string): Promise<void> {
  await db.update(taskComments).set({ body, editedAt: sql`now()` }).where(eq(taskComments.id, commentId))
}

export async function softDeleteComment(db: DbExecutor, commentId: string): Promise<void> {
  await db.update(taskComments).set({ deletedAt: sql`now()` }).where(eq(taskComments.id, commentId))
}
