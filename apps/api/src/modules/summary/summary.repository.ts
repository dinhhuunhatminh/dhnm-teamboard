import { and, eq, isNull, sql } from 'drizzle-orm'
import type { DbExecutor } from '../../db/client.js'
import { projects, tasks } from '../../db/schema/index.js'

export type SummaryRow = {
  todo: number
  inProgress: number
  done: number
  overdue: number
  unassigned: number
  mineOpen: number
  mineOverdue: number
  projects: number
}

// Chỉ tính việc ĐANG HOẠT ĐỘNG: chưa lưu trữ và thuộc dự án chưa lưu trữ. "Quá hạn" = có hạn nhỏ hơn today và chưa
// hoàn thành; today do client gửi (ngày lịch theo giờ máy người dùng), so sánh ngày thuần nên không lệch múi giờ.
export async function summarize(
  db: DbExecutor,
  input: { workspaceId: string; userId: string; today: string },
): Promise<SummaryRow> {
  const open = sql`${tasks.status} <> 'done'`
  const overdue = sql`${tasks.dueDate} is not null and ${tasks.dueDate} < ${input.today}::date and ${open}`
  const mine = sql`${tasks.assigneeUserId} = ${input.userId}`
  const [row] = await db
    .select({
      todo: sql<number>`count(*) filter (where ${tasks.status} = 'todo')::int`,
      inProgress: sql<number>`count(*) filter (where ${tasks.status} = 'in_progress')::int`,
      done: sql<number>`count(*) filter (where ${tasks.status} = 'done')::int`,
      overdue: sql<number>`count(*) filter (where ${overdue})::int`,
      unassigned: sql<number>`count(*) filter (where ${tasks.assigneeUserId} is null and ${open})::int`,
      mineOpen: sql<number>`count(*) filter (where ${mine} and ${open})::int`,
      mineOverdue: sql<number>`count(*) filter (where ${mine} and ${overdue})::int`,
    })
    .from(tasks)
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .where(and(eq(tasks.workspaceId, input.workspaceId), isNull(tasks.archivedAt), isNull(projects.archivedAt)))
  const [projectRow] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(projects)
    .where(and(eq(projects.workspaceId, input.workspaceId), isNull(projects.archivedAt)))
  return { ...row!, projects: projectRow?.total ?? 0 }
}
