import { randomUUID } from 'node:crypto'
import { and, count, eq, isNotNull, isNull, sql, type SQL } from 'drizzle-orm'
import { newestFirst } from '../../db/order.js'
import type { DbExecutor } from '../../db/client.js'
import {
  memberships,
  workspaces,
  type Workspace,
  type WorkspaceRole,
} from '../../db/schema/index.js'
import type { ListWorkspacesQuery } from './workspaces.schemas.js'

// Repository chỉ chứa SQL, không chứa quy tắc nghiệp vụ và không tự mở transaction:
// service quyết định ai được làm gì và truyền vào cùng một tx khi cần nhiều bước.

export type WorkspaceWithRole = { workspace: Workspace; role: WorkspaceRole }

// Thoát %, _ và \ để tên nhóm chứa các ký tự này được tìm như ký tự thường, không thành ký tự đại diện của LIKE.
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, match => `\\${match}`)
}

// Điều kiện lọc của danh sách "nhóm của tôi". LUÔN có membership của chính người gọi: đây là chỗ bảo đảm
// người dùng không bao giờ thấy nhóm của người khác, kể cả khi truyền bộ lọc lạ.
function listConditions(userId: string, query: ListWorkspacesQuery): SQL {
  const conditions: SQL[] = [eq(memberships.userId, userId)]
  if (query.archive === 'active') conditions.push(isNull(workspaces.archivedAt))
  if (query.archive === 'archived') conditions.push(isNotNull(workspaces.archivedAt))
  if (query.q) conditions.push(sql`${workspaces.name} ILIKE ${`%${escapeLike(query.q)}%`}`)
  return and(...conditions)!
}

export async function listWorkspacesForUser(
  db: DbExecutor,
  userId: string,
  query: ListWorkspacesQuery,
): Promise<{ items: WorkspaceWithRole[]; total: number }> {
  const where = listConditions(userId, query)

  const rows = await db
    .select({ workspace: workspaces, role: memberships.role })
    .from(memberships)
    .innerJoin(workspaces, eq(workspaces.id, memberships.workspaceId))
    .where(where)
    // Thứ tự cố định createdAt desc, id desc: id phá hòa để phân trang không trùng/sót dòng.
    .orderBy(newestFirst(workspaces.createdAt), newestFirst(workspaces.id))
    .limit(query.limit)
    .offset((query.page - 1) * query.limit)

  const [totalRow] = await db
    .select({ total: count() })
    .from(memberships)
    .innerJoin(workspaces, eq(workspaces.id, memberships.workspaceId))
    .where(where)

  return { items: rows, total: totalRow?.total ?? 0 }
}

// Chỉ trả về khi người gọi CÓ membership. Không có membership và nhóm không tồn tại cho cùng kết quả null,
// nên phía trên trả cùng một 404 và không lộ nhóm nào tồn tại.
export async function findWorkspaceForUser(
  db: DbExecutor,
  workspaceId: string,
  userId: string,
): Promise<WorkspaceWithRole | null> {
  const [row] = await db
    .select({ workspace: workspaces, role: memberships.role })
    .from(memberships)
    .innerJoin(workspaces, eq(workspaces.id, memberships.workspaceId))
    .where(and(eq(memberships.workspaceId, workspaceId), eq(memberships.userId, userId)))
    .limit(1)
  return row ?? null
}

// Khóa DÒNG của nhóm này (không phải cả bảng) cho tới hết transaction: các thay đổi khác vào CÙNG nhóm phải
// chờ, nhóm khác không bị ảnh hưởng. Trả null nếu nhóm không tồn tại.
export async function lockWorkspace(db: DbExecutor, workspaceId: string): Promise<Workspace | null> {
  const [row] = await db.select().from(workspaces).where(eq(workspaces.id, workspaceId)).for('update').limit(1)
  return row ?? null
}

export async function findMembershipRole(
  db: DbExecutor,
  workspaceId: string,
  userId: string,
): Promise<WorkspaceRole | null> {
  const [row] = await db
    .select({ role: memberships.role })
    .from(memberships)
    .where(and(eq(memberships.workspaceId, workspaceId), eq(memberships.userId, userId)))
    .limit(1)
  return row?.role ?? null
}

export async function insertWorkspace(db: DbExecutor, name: string): Promise<Workspace> {
  const [row] = await db.insert(workspaces).values({ id: randomUUID(), name }).returning()
  return row!
}

export async function insertMembership(
  db: DbExecutor,
  input: { workspaceId: string; userId: string; role: WorkspaceRole },
): Promise<void> {
  await db.insert(memberships).values(input)
}

// updated_at phải được đặt tay: DEFAULT now() của cột chỉ chạy khi INSERT (docs/DU-LIEU.md mục 6.1).
// now() là thời điểm của database, không phụ thuộc đồng hồ máy chạy Node.
export async function updateWorkspace(
  db: DbExecutor,
  workspaceId: string,
  changes: { name?: string; archivedAt?: SQL | null },
): Promise<Workspace> {
  const [row] = await db
    .update(workspaces)
    .set({ ...changes, updatedAt: sql`now()` })
    .where(eq(workspaces.id, workspaceId))
    .returning()
  return row!
}
