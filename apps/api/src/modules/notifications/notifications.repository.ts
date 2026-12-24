import { randomUUID } from 'node:crypto'
import { and, count, eq, isNull, sql } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import { newestFirst } from '../../db/order.js'
import type { DbExecutor } from '../../db/client.js'
import { memberships, notifications, projects, tasks, users, type NotificationType } from '../../db/schema/index.js'

export type NotificationRow = {
  id: string
  type: NotificationType
  workspaceId: string
  taskId: string
  taskTitle: string
  projectId: string
  projectName: string
  actorId: string
  actorEmail: string
  readAt: Date | null
  createdAt: Date
}

const actor = alias(users, 'actor')

export async function insertNotifications(
  db: DbExecutor,
  rows: { recipientId: string; actorId: string; workspaceId: string; taskId: string; type: NotificationType }[],
): Promise<void> {
  if (rows.length === 0) return
  await db.insert(notifications).values(rows.map(row => ({ id: randomUUID(), ...row })))
}

// Người nhận chỉ thấy thông báo của nhóm mà họ CÒN là thành viên: bị gỡ khỏi nhóm thì tiêu đề công việc không còn lộ.
function visibleTo(userId: string) {
  return and(eq(notifications.recipientId, userId), stillMember(userId))!
}

function stillMember(userId: string) {
  return sql`exists (select 1 from ${memberships} where ${memberships.workspaceId} = ${notifications.workspaceId} and ${memberships.userId} = ${userId})`
}

export async function listNotifications(
  db: DbExecutor,
  input: { userId: string; unreadOnly: boolean; page: number; limit: number },
): Promise<{ items: NotificationRow[]; total: number }> {
  const where = and(visibleTo(input.userId), input.unreadOnly ? isNull(notifications.readAt) : undefined)!
  const items = await db
    .select({
      id: notifications.id,
      type: notifications.type,
      workspaceId: notifications.workspaceId,
      taskId: notifications.taskId,
      taskTitle: tasks.title,
      projectId: tasks.projectId,
      projectName: projects.name,
      actorId: notifications.actorId,
      actorEmail: actor.email,
      readAt: notifications.readAt,
      createdAt: notifications.createdAt,
    })
    .from(notifications)
    .innerJoin(tasks, eq(tasks.id, notifications.taskId))
    .innerJoin(projects, and(eq(projects.id, tasks.projectId), eq(projects.workspaceId, tasks.workspaceId)))
    .innerJoin(actor, eq(actor.id, notifications.actorId))
    .where(where)
    .orderBy(newestFirst(notifications.createdAt), newestFirst(notifications.id))
    .limit(input.limit)
    .offset((input.page - 1) * input.limit)
  const [totalRow] = await db.select({ total: count() }).from(notifications).where(where)
  return { items, total: totalRow?.total ?? 0 }
}

export async function countUnread(db: DbExecutor, userId: string): Promise<number> {
  const [row] = await db
    .select({ total: count() })
    .from(notifications)
    .where(and(visibleTo(userId), isNull(notifications.readAt)))
  return row?.total ?? 0
}

// Đánh dấu một thông báo của CHÍNH người gọi đã đọc. false = không tồn tại, không phải của họ hoặc nhóm không còn hiển thị.
export async function markRead(db: DbExecutor, userId: string, id: string): Promise<boolean> {
  const rows = await db
    .update(notifications)
    // Giữ mốc đọc đầu tiên nếu đã đọc rồi (gọi lại không đổi).
    .set({ readAt: sql`coalesce(${notifications.readAt}, now())` })
    .where(and(eq(notifications.id, id), visibleTo(userId)))
    .returning({ id: notifications.id })
  return rows.length === 1
}

export async function markAllRead(db: DbExecutor, userId: string): Promise<number> {
  const rows = await db
    .update(notifications)
    .set({ readAt: sql`now()` })
    .where(and(visibleTo(userId), isNull(notifications.readAt)))
    .returning({ id: notifications.id })
  return rows.length
}
