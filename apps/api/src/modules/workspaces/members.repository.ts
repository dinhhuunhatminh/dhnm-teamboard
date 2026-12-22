import { and, asc, count, eq, type SQL } from 'drizzle-orm'
import type { DbExecutor } from '../../db/client.js'
import { memberships, users, type WorkspaceRole } from '../../db/schema/index.js'

// Chỉ chứa SQL. Quy tắc "ai được đổi ai" nằm ở members.service.ts.

export type MemberRow = {
  workspaceId: string
  userId: string
  email: string
  role: WorkspaceRole
  joinedAt: Date
}

const memberColumns = {
  workspaceId: memberships.workspaceId,
  userId: memberships.userId,
  email: users.email,
  role: memberships.role,
  joinedAt: memberships.joinedAt,
}

export async function listMembers(
  db: DbExecutor,
  workspaceId: string,
  query: { page: number; limit: number; role?: WorkspaceRole | undefined },
): Promise<{ items: MemberRow[]; total: number }> {
  const conditions: SQL[] = [eq(memberships.workspaceId, workspaceId)]
  if (query.role) conditions.push(eq(memberships.role, query.role))
  const where = and(...conditions)!

  const items = await db
    .select(memberColumns)
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(where)
    // Thứ tự cố định joinedAt tăng dần, userId phá hòa: phân trang không trùng/sót dòng (docs/API.md mục 6).
    .orderBy(asc(memberships.joinedAt), asc(memberships.userId))
    .limit(query.limit)
    .offset((query.page - 1) * query.limit)

  const [totalRow] = await db.select({ total: count() }).from(memberships).where(where)
  return { items, total: totalRow?.total ?? 0 }
}

export async function findMember(db: DbExecutor, workspaceId: string, userId: string): Promise<MemberRow | null> {
  const [row] = await db
    .select(memberColumns)
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(and(eq(memberships.workspaceId, workspaceId), eq(memberships.userId, userId)))
    .limit(1)
  return row ?? null
}

export async function setMemberRole(
  db: DbExecutor,
  workspaceId: string,
  userId: string,
  role: WorkspaceRole,
): Promise<void> {
  await db
    .update(memberships)
    .set({ role })
    .where(and(eq(memberships.workspaceId, workspaceId), eq(memberships.userId, userId)))
}

export async function deleteMembership(db: DbExecutor, workspaceId: string, userId: string): Promise<void> {
  await db
    .delete(memberships)
    .where(and(eq(memberships.workspaceId, workspaceId), eq(memberships.userId, userId)))
}
