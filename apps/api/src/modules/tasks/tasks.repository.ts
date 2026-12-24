import { randomUUID } from 'node:crypto'
import { and, asc, count, desc, eq, isNotNull, isNull, or, sql, type SQL } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import { newestFirst, oldestFirst } from '../../db/order.js'
import type { DbExecutor } from '../../db/client.js'
import { projects, tasks, users, workspaces, type TaskStatus } from '../../db/schema/index.js'
import { bottomPosition, type ColumnItem } from './tasks.position.js'
import { escapeLike } from '../workspaces/workspaces.repository.js'
import type { ListTasksQuery } from './tasks.schemas.js'

// Chỉ chứa SQL. Quyền, trạng thái cha, version và kiểm assignee nằm ở tasks.service.ts.

export type TaskRow = {
  id: string
  workspaceId: string
  projectId: string
  projectName: string
  title: string
  description: string
  status: TaskStatus
  createdById: string
  createdByEmail: string
  assigneeUserId: string | null
  assigneeEmail: string | null
  dueDate: string | null
  archivedAt: Date | null
  projectArchivedAt: Date | null
  workspaceArchivedAt: Date | null
  version: number
  createdAt: Date
  updatedAt: Date
}

const creator = alias(users, 'creator')
const assignee = alias(users, 'assignee')

const taskColumns = {
  id: tasks.id,
  workspaceId: tasks.workspaceId,
  projectId: tasks.projectId,
  projectName: projects.name,
  title: tasks.title,
  description: tasks.description,
  status: tasks.status,
  createdById: tasks.createdBy,
  createdByEmail: creator.email,
  assigneeUserId: tasks.assigneeUserId,
  assigneeEmail: assignee.email,
  dueDate: tasks.dueDate,
  archivedAt: tasks.archivedAt,
  projectArchivedAt: projects.archivedAt,
  workspaceArchivedAt: workspaces.archivedAt,
  version: tasks.version,
  createdAt: tasks.createdAt,
  updatedAt: tasks.updatedAt,
}

function selectTasks(db: DbExecutor) {
  return db
    .select(taskColumns)
    .from(tasks)
    // Join theo cặp (id, workspace_id): project luôn thuộc đúng nhóm của task.
    .innerJoin(projects, and(eq(projects.id, tasks.projectId), eq(projects.workspaceId, tasks.workspaceId)))
    .innerJoin(workspaces, eq(workspaces.id, tasks.workspaceId))
    .innerJoin(creator, eq(creator.id, tasks.createdBy))
    .leftJoin(assignee, eq(assignee.id, tasks.assigneeUserId))
}

// Hiệu lực lưu trữ của task = cờ riêng HOẶC project cha HOẶC nhóm cha (docs/API.md mục 6).
const effectivelyArchived = or(isNotNull(tasks.archivedAt), isNotNull(projects.archivedAt), isNotNull(workspaces.archivedAt))!
const effectivelyActive = and(isNull(tasks.archivedAt), isNull(projects.archivedAt), isNull(workspaces.archivedAt))!

function listConditions(input: { workspaceId: string; projectId?: string; userId: string; query: ListTasksQuery }): SQL {
  const { query } = input
  // LUÔN có workspace_id: task của nhóm khác không bao giờ lọt vào kết quả.
  const conditions: SQL[] = [eq(tasks.workspaceId, input.workspaceId)]
  if (input.projectId) conditions.push(eq(tasks.projectId, input.projectId))
  if (query.archive === 'active') conditions.push(effectivelyActive)
  if (query.archive === 'archived') conditions.push(effectivelyArchived)
  if (query.status) conditions.push(eq(tasks.status, query.status))
  if (query.assignee === 'unassigned') conditions.push(isNull(tasks.assigneeUserId))
  else if (query.assignee === 'me') conditions.push(eq(tasks.assigneeUserId, input.userId))
  else if (query.assignee) conditions.push(eq(tasks.assigneeUserId, query.assignee))
  if (query.q) conditions.push(sql`${tasks.title} ILIKE ${`%${escapeLike(query.q)}%`}`)
  return and(...conditions)!
}

// Tên cột và chiều sắp xếp đến từ whitelist ở schema, không ghép chuỗi từ client. id luôn phá hòa cùng chiều.
function orderBy(query: ListTasksQuery): SQL[] {
  const direction = query.order === 'asc' ? asc : desc
  const tieBreak = direction(tasks.id)
  switch (query.sort) {
    case 'updatedAt':
      return [direction(tasks.updatedAt), tieBreak]
    case 'title':
      return [direction(sql`lower(${tasks.title})`), tieBreak]
    case 'position':
      // Thứ tự Kanban: chỉ có nghĩa khi lọc theo một trạng thái; id phá hòa.
      return [direction(tasks.position), tieBreak]
    case 'dueDate':
      // Chưa đặt hạn (NULL) luôn xếp cuối, cả khi tăng lẫn giảm dần.
      return [sql`${tasks.dueDate} ${sql.raw(query.order)} nulls last`, tieBreak]
    default: {
      const by = query.order === 'asc' ? oldestFirst : newestFirst
      return [by(tasks.createdAt), by(tasks.id)]
    }
  }
}

export async function listTasks(
  db: DbExecutor,
  input: { workspaceId: string; projectId?: string; userId: string; query: ListTasksQuery },
): Promise<{ items: TaskRow[]; total: number }> {
  const where = listConditions(input)
  const items = await selectTasks(db)
    .where(where)
    .orderBy(...orderBy(input.query))
    .limit(input.query.limit)
    .offset((input.query.page - 1) * input.query.limit)

  const [totalRow] = await db
    .select({ total: count() })
    .from(tasks)
    .innerJoin(projects, and(eq(projects.id, tasks.projectId), eq(projects.workspaceId, tasks.workspaceId)))
    .innerJoin(workspaces, eq(workspaces.id, tasks.workspaceId))
    .where(where)
  return { items, total: totalRow?.total ?? 0 }
}

// Tìm theo (id, workspace_id): task của nhóm khác cho kết quả null, thành cùng một 404.
export async function findTask(
  db: DbExecutor,
  workspaceId: string,
  taskId: string,
  options: { lock?: boolean } = {},
): Promise<TaskRow | null> {
  const query = selectTasks(db)
    .where(and(eq(tasks.id, taskId), eq(tasks.workspaceId, workspaceId)))
    .limit(1)
  // FOR UPDATE OF tasks: chỉ khóa dòng task, không khóa các dòng được join.
  const [row] = options.lock ? await query.for('update', { of: tasks }) : await query
  return row ?? null
}

export async function insertTask(
  db: DbExecutor,
  input: {
    workspaceId: string
    projectId: string
    title: string
    description: string
    status: TaskStatus
    createdBy: string
    assigneeUserId: string | null
    dueDate: string | null
  },
): Promise<string> {
  // Thẻ mới nằm cuối cột của trạng thái ban đầu. Gọi trong khóa nhóm nên không ai chen giữa hai bước.
  const column = await listColumn(db, input.workspaceId, input.projectId, input.status)
  const [row] = await db
    .insert(tasks)
    .values({ id: randomUUID(), ...input, position: bottomPosition(column) })
    .returning({ id: tasks.id })
  return row!.id
}

// Các thẻ đang hoạt động của một cột Kanban (project + status), thứ tự tăng dần, trừ thẻ excludeId (thẻ đang di chuyển).
export async function listColumn(
  db: DbExecutor,
  workspaceId: string,
  projectId: string,
  status: TaskStatus,
  excludeId?: string,
): Promise<ColumnItem[]> {
  const conditions = [
    eq(tasks.workspaceId, workspaceId),
    eq(tasks.projectId, projectId),
    eq(tasks.status, status),
    isNull(tasks.archivedAt),
  ]
  if (excludeId) conditions.push(sql`${tasks.id} <> ${excludeId}`)
  return db
    .select({ id: tasks.id, position: tasks.position })
    .from(tasks)
    .where(and(...conditions))
    .orderBy(asc(tasks.position), asc(tasks.id))
}

// Đánh số lại cả cột. Không đổi version: thứ tự là chuyện hiển thị, không làm form đang mở của người khác thành cũ.
export async function setPositions(db: DbExecutor, items: ColumnItem[]): Promise<void> {
  for (const item of items) await db.update(tasks).set({ position: item.position }).where(eq(tasks.id, item.id))
}

// updated_at và version đặt tay (DEFAULT chỉ chạy khi INSERT). Chỉ cập nhật khi version khớp: dù tầng trên có lỗi,
// một bản cũ cũng không ghi đè được bản mới.
export async function updateTask(
  db: DbExecutor,
  input: {
    workspaceId: string
    taskId: string
    expectedVersion: number
    changes: {
      title?: string
      description?: string
      status?: TaskStatus
      assigneeUserId?: string | null
      dueDate?: string | null
      position?: number
      archivedAt?: SQL | null
    }
  },
): Promise<boolean> {
  const rows = await db
    .update(tasks)
    .set({ ...input.changes, version: sql`${tasks.version} + 1`, updatedAt: sql`now()` })
    .where(
      and(
        eq(tasks.id, input.taskId),
        eq(tasks.workspaceId, input.workspaceId),
        eq(tasks.version, input.expectedVersion),
      ),
    )
    .returning({ id: tasks.id })
  return rows.length === 1
}

// Gỡ thành viên / họ tự rời / hạ xuống viewer: bỏ assignee MỌI task của họ trong nhóm, kể cả task và project đã lưu
// trữ, và tăng version để form cũ nhận 409 thay vì giao lại cho người đã mất quyền (docs/TRANSACTION.md mục 4).
// clock_timestamp() là thời điểm thật của câu lệnh, không phải thời điểm bắt đầu transaction.
export async function unassignTasksOfMember(db: DbExecutor, workspaceId: string, userId: string): Promise<string[]> {
  const rows = await db
    .update(tasks)
    .set({ assigneeUserId: null, version: sql`${tasks.version} + 1`, updatedAt: sql`clock_timestamp()` })
    .where(and(eq(tasks.workspaceId, workspaceId), eq(tasks.assigneeUserId, userId)))
    .returning({ id: tasks.id })
  return rows.map(row => row.id)
}
