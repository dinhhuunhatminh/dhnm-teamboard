import { randomUUID } from 'node:crypto'
import { and, asc, count, eq, isNull, sql } from 'drizzle-orm'
import type { DbExecutor } from '../../db/client.js'
import { taskAttachments, tasks, users } from '../../db/schema/index.js'

// Chỉ chứa SQL. Quyền và trạng thái lưu trữ nằm ở attachments.service.ts.
export type AttachmentRow = {
  id: string
  taskId: string
  uploaderId: string
  uploaderEmail: string
  fileName: string
  contentType: string
  sizeBytes: number
  createdAt: Date
}

const columns = {
  id: taskAttachments.id,
  taskId: taskAttachments.taskId,
  uploaderId: taskAttachments.uploaderId,
  uploaderEmail: users.email,
  fileName: taskAttachments.fileName,
  contentType: taskAttachments.contentType,
  sizeBytes: taskAttachments.sizeBytes,
  createdAt: taskAttachments.createdAt,
}

// Luôn nối tasks và lọc theo workspace_id: tệp của task nhóm khác không bao giờ lọt vào kết quả.
function selectAttachments(db: DbExecutor) {
  return db
    .select(columns)
    .from(taskAttachments)
    .innerJoin(tasks, eq(tasks.id, taskAttachments.taskId))
    .innerJoin(users, eq(users.id, taskAttachments.uploaderId))
}

export async function listAttachments(db: DbExecutor, workspaceId: string, taskId: string): Promise<AttachmentRow[]> {
  return selectAttachments(db)
    .where(
      and(eq(tasks.workspaceId, workspaceId), eq(taskAttachments.taskId, taskId), isNull(taskAttachments.deletedAt)),
    )
    .orderBy(asc(taskAttachments.createdAt), asc(taskAttachments.id))
}

export async function findAttachment(
  db: DbExecutor,
  workspaceId: string,
  taskId: string,
  attachmentId: string,
): Promise<AttachmentRow | null> {
  const [row] = await selectAttachments(db)
    .where(
      and(
        eq(taskAttachments.id, attachmentId),
        eq(taskAttachments.taskId, taskId),
        eq(tasks.workspaceId, workspaceId),
        isNull(taskAttachments.deletedAt),
      ),
    )
    .limit(1)
  return row ?? null
}

export async function countActive(db: DbExecutor, taskId: string): Promise<number> {
  const [row] = await db
    .select({ total: count() })
    .from(taskAttachments)
    .where(and(eq(taskAttachments.taskId, taskId), isNull(taskAttachments.deletedAt)))
  return row?.total ?? 0
}

export async function insertAttachment(
  db: DbExecutor,
  input: { id?: string; taskId: string; uploaderId: string; fileName: string; contentType: string; sizeBytes: number },
): Promise<string> {
  const id = input.id ?? randomUUID()
  await db.insert(taskAttachments).values({ ...input, id })
  return id
}

export async function softDeleteAttachment(db: DbExecutor, attachmentId: string): Promise<void> {
  await db.update(taskAttachments).set({ deletedAt: sql`now()` }).where(eq(taskAttachments.id, attachmentId))
}
