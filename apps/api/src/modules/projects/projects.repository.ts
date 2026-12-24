import { randomUUID } from 'node:crypto'
import { and, count, eq, isNotNull, isNull, or, sql, type SQL } from 'drizzle-orm'
import { newestFirst } from '../../db/order.js'
import type { DbExecutor } from '../../db/client.js'
import { projects, users, workspaces } from '../../db/schema/index.js'
import { escapeLike } from '../workspaces/workspaces.repository.js'
import type { ListProjectsQuery } from './projects.schemas.js'

// Chỉ chứa SQL. Quy tắc quyền, trạng thái và version nằm ở projects.service.ts.

export type ProjectRow = {
  id: string
  workspaceId: string
  name: string
  description: string
  createdById: string
  createdByEmail: string
  archivedAt: Date | null
  // Cờ lưu trữ của nhóm cha, để tính effectiveArchived.
  workspaceArchivedAt: Date | null
  version: number
  createdAt: Date
  updatedAt: Date
}

const projectColumns = {
  id: projects.id,
  workspaceId: projects.workspaceId,
  name: projects.name,
  description: projects.description,
  createdById: projects.createdBy,
  createdByEmail: users.email,
  archivedAt: projects.archivedAt,
  workspaceArchivedAt: workspaces.archivedAt,
  version: projects.version,
  createdAt: projects.createdAt,
  updatedAt: projects.updatedAt,
}

// Hiệu lực lưu trữ = cờ riêng của project HOẶC cờ của nhóm cha (docs/API.md mục 6).
const effectivelyArchived = or(isNotNull(projects.archivedAt), isNotNull(workspaces.archivedAt))!
const effectivelyActive = and(isNull(projects.archivedAt), isNull(workspaces.archivedAt))!

function listConditions(workspaceId: string, query: ListProjectsQuery): SQL {
  // LUÔN có workspace_id: project của nhóm khác không bao giờ lọt vào kết quả.
  const conditions: SQL[] = [eq(projects.workspaceId, workspaceId)]
  if (query.archive === 'active') conditions.push(effectivelyActive)
  if (query.archive === 'archived') conditions.push(effectivelyArchived)
  if (query.q) conditions.push(sql`${projects.name} ILIKE ${`%${escapeLike(query.q)}%`}`)
  return and(...conditions)!
}

export async function listProjects(
  db: DbExecutor,
  workspaceId: string,
  query: ListProjectsQuery,
): Promise<{ items: ProjectRow[]; total: number }> {
  const where = listConditions(workspaceId, query)
  const base = () =>
    db
      .select(projectColumns)
      .from(projects)
      .innerJoin(workspaces, eq(workspaces.id, projects.workspaceId))
      .innerJoin(users, eq(users.id, projects.createdBy))

  const items = await base()
    .where(where)
    // Thứ tự cố định createdAt desc, id desc: id phá hòa để phân trang không trùng/sót dòng.
    .orderBy(newestFirst(projects.createdAt), newestFirst(projects.id))
    .limit(query.limit)
    .offset((query.page - 1) * query.limit)

  const [totalRow] = await db
    .select({ total: count() })
    .from(projects)
    .innerJoin(workspaces, eq(workspaces.id, projects.workspaceId))
    .where(where)
  return { items, total: totalRow?.total ?? 0 }
}

// Tìm theo (id, workspace_id): project của nhóm khác cho kết quả null, thành cùng một 404.
export async function findProject(
  db: DbExecutor,
  workspaceId: string,
  projectId: string,
  options: { lock?: boolean } = {},
): Promise<ProjectRow | null> {
  const query = db
    .select(projectColumns)
    .from(projects)
    .innerJoin(workspaces, eq(workspaces.id, projects.workspaceId))
    .innerJoin(users, eq(users.id, projects.createdBy))
    .where(and(eq(projects.id, projectId), eq(projects.workspaceId, workspaceId)))
    .limit(1)
  // FOR UPDATE OF projects: chỉ khóa dòng project, không khóa dòng nhóm/người dùng được join.
  const [row] = options.lock ? await query.for('update', { of: projects }) : await query
  return row ?? null
}

export async function insertProject(
  db: DbExecutor,
  input: { workspaceId: string; name: string; description: string; createdBy: string },
): Promise<string> {
  const [row] = await db
    .insert(projects)
    .values({ id: randomUUID(), ...input })
    .returning({ id: projects.id })
  return row!.id
}

// updated_at và version đặt tay: DEFAULT của cột chỉ chạy khi INSERT. Chỉ cập nhật khi version khớp,
// nên dù có lỗi ở tầng trên, một bản cũ cũng không thể ghi đè bản mới.
export async function updateProject(
  db: DbExecutor,
  input: {
    workspaceId: string
    projectId: string
    expectedVersion: number
    changes: { name?: string; description?: string; archivedAt?: SQL | null }
  },
): Promise<boolean> {
  const rows = await db
    .update(projects)
    .set({ ...input.changes, version: sql`${projects.version} + 1`, updatedAt: sql`now()` })
    .where(
      and(
        eq(projects.id, input.projectId),
        eq(projects.workspaceId, input.workspaceId),
        eq(projects.version, input.expectedVersion),
      ),
    )
    .returning({ id: projects.id })
  return rows.length === 1
}
