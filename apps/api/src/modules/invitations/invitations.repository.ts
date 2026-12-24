import { randomUUID } from 'node:crypto'
import { and, count, eq, inArray, sql, type SQL } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import { newestFirst } from '../../db/order.js'
import type { DbExecutor } from '../../db/client.js'
import {
  invitations,
  memberships,
  users,
  workspaces,
  type Invitation,
  type InvitationRole,
  type InvitationStatus,
  type WorkspaceRole,
} from '../../db/schema/index.js'

// Chỉ chứa SQL. Quy tắc ai được mời/thu hồi/nhận nằm ở invitations.service.ts.

// Một lời mời kèm mọi thứ cần để dựng DTO và tính canAccept: tên người mời, vai trò HIỆN TẠI của người mời,
// người đã nhận (nếu có) và trạng thái lưu trữ của nhóm.
export type InvitationRow = {
  invitation: Invitation
  inviterEmail: string
  inviterRole: WorkspaceRole | null
  acceptedByEmail: string | null
  workspaceArchivedAt: Date | null
}

const inviter = alias(users, 'inviter')
const acceptedUser = alias(users, 'accepted_user')
const inviterMembership = alias(memberships, 'inviter_membership')

function selectRows(db: DbExecutor) {
  return db
    .select({
      invitation: invitations,
      inviterEmail: inviter.email,
      inviterRole: inviterMembership.role,
      acceptedByEmail: acceptedUser.email,
      workspaceArchivedAt: workspaces.archivedAt,
    })
    .from(invitations)
    .innerJoin(inviter, eq(inviter.id, invitations.invitedBy))
    .innerJoin(workspaces, eq(workspaces.id, invitations.workspaceId))
    .leftJoin(
      inviterMembership,
      and(eq(inviterMembership.workspaceId, invitations.workspaceId), eq(inviterMembership.userId, invitations.invitedBy)),
    )
    .leftJoin(acceptedUser, eq(acceptedUser.id, invitations.acceptedBy))
}

export async function listInvitations(
  db: DbExecutor,
  workspaceId: string,
  query: {
    page: number
    limit: number
    status: InvitationStatus | 'all'
    // Admin chỉ được thấy lời mời member/viewer: giới hạn vai trò ngay trong SQL để cả tổng số cũng theo phạm vi này.
    visibleRoles?: InvitationRole[] | undefined
  },
): Promise<{ items: InvitationRow[]; total: number }> {
  const conditions: SQL[] = [eq(invitations.workspaceId, workspaceId)]
  if (query.status !== 'all') conditions.push(eq(invitations.status, query.status))
  if (query.visibleRoles) conditions.push(inArray(invitations.role, query.visibleRoles))
  const where = and(...conditions)!

  const items = await selectRows(db)
    .where(where)
    .orderBy(newestFirst(invitations.createdAt), newestFirst(invitations.id))
    .limit(query.limit)
    .offset((query.page - 1) * query.limit)

  const [totalRow] = await db.select({ total: count() }).from(invitations).where(where)
  return { items, total: totalRow?.total ?? 0 }
}

export async function findInvitationRow(
  db: DbExecutor,
  workspaceId: string,
  invitationId: string,
): Promise<InvitationRow | null> {
  const [row] = await selectRows(db)
    .where(and(eq(invitations.id, invitationId), eq(invitations.workspaceId, workspaceId)))
    .limit(1)
  return row ?? null
}

// Lời mời đang chờ của (nhóm, email), khóa dòng để hai yêu cầu mời lại cùng lúc xếp hàng.
export async function lockPendingByEmail(db: DbExecutor, workspaceId: string, email: string): Promise<Invitation | null> {
  const [row] = await db
    .select()
    .from(invitations)
    .where(and(eq(invitations.workspaceId, workspaceId), eq(invitations.email, email), eq(invitations.status, 'pending')))
    .for('update')
    .limit(1)
  return row ?? null
}

// Kết thúc lời mời đang chờ bằng MỘT câu lệnh có điều kiện: quá hạn thì ghi 'expired', còn hạn thì 'revoked'.
// Mốc thời gian lấy từ đồng hồ database tại lúc chạy câu lệnh (không phải mốc đầu transaction): sau khi chờ khóa lâu
// vẫn đúng (docs/TRANSACTION.md mục 6). Trả null nếu lúc đó nó không còn ở trạng thái chờ.
export async function closePending(db: DbExecutor, invitationId: string): Promise<InvitationStatus | null> {
  const [row] = await db
    .update(invitations)
    .set({
      status: sql`CASE WHEN ${invitations.expiresAt} <= clock_timestamp() THEN 'expired' ELSE 'revoked' END`,
      resolvedAt: sql`clock_timestamp()`,
    })
    .where(and(eq(invitations.id, invitationId), eq(invitations.status, 'pending')))
    .returning({ status: invitations.status })
  return row?.status ?? null
}

export const INVITATION_TTL_DAYS = 7

export async function insertInvitation(
  db: DbExecutor,
  input: { workspaceId: string; email: string; role: InvitationRole; invitedBy: string; tokenHash: string },
): Promise<string> {
  const id = randomUUID()
  await db.insert(invitations).values({
    id,
    ...input,
    // Hai mốc đều lấy từ đồng hồ database lúc ghi, hạn luôn sau ngày tạo đúng 7 ngày.
    createdAt: sql`clock_timestamp()`,
    expiresAt: sql`clock_timestamp() + make_interval(days => ${INVITATION_TTL_DAYS})`,
  })
  return id
}

// Email này đã là thành viên của nhóm chưa (so theo email tài khoản, vì người được mời có thể đã có tài khoản).
export async function isEmailMember(db: DbExecutor, workspaceId: string, email: string): Promise<boolean> {
  const [row] = await db
    .select({ userId: memberships.userId })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(and(eq(memberships.workspaceId, workspaceId), eq(users.email, email)))
    .limit(1)
  return Boolean(row)
}

// Tra theo hash để biết lời mời thuộc nhóm nào (chỉ để định tuyến, chưa phải kết luận hợp lệ).
export async function findWorkspaceIdByTokenHash(db: DbExecutor, tokenHash: string): Promise<string | null> {
  const [row] = await db
    .select({ workspaceId: invitations.workspaceId })
    .from(invitations)
    .where(eq(invitations.tokenHash, tokenHash))
    .limit(1)
  return row?.workspaceId ?? null
}

export async function lockByTokenHash(db: DbExecutor, tokenHash: string): Promise<Invitation | null> {
  const [row] = await db.select().from(invitations).where(eq(invitations.tokenHash, tokenHash)).for('update').limit(1)
  return row ?? null
}

// Đánh dấu đã nhận: điều kiện nằm ngay trong UPDATE (còn chờ VÀ chưa hết hạn theo đồng hồ database lúc này),
// nên hai yêu cầu nhận cùng một token chỉ một yêu cầu cập nhật được dòng.
export async function markAccepted(db: DbExecutor, invitationId: string, userId: string): Promise<boolean> {
  const rows = await db
    .update(invitations)
    .set({ status: 'accepted', acceptedBy: userId, resolvedAt: sql`clock_timestamp()` })
    .where(
      and(
        eq(invitations.id, invitationId),
        eq(invitations.status, 'pending'),
        sql`${invitations.expiresAt} > clock_timestamp()`,
      ),
    )
    .returning({ id: invitations.id })
  return rows.length === 1
}

