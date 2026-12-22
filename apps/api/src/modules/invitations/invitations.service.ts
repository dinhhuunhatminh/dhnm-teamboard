import type { Db } from '../../db/client.js'
import type { InvitationRole, InvitationStatus } from '../../db/schema/index.js'
import { withTransaction } from '../../db/transaction.js'
import { ApiError } from '../../lib/api-error.js'
import { generateInvitationToken, hashToken, isTokenFormat } from '../../security/tokens.js'
import { findMember, type MemberRow } from '../workspaces/members.repository.js'
import { withWorkspaceLock } from '../workspaces/workspaces.lock.js'
import { findMembershipRole, insertMembership, lockWorkspace } from '../workspaces/workspaces.repository.js'
import {
  closePending,
  findInvitationRow,
  findWorkspaceIdByTokenHash,
  insertInvitation,
  isEmailMember,
  listInvitations,
  lockByTokenHash,
  lockPendingByEmail,
  markAccepted,
  type InvitationRow,
} from './invitations.repository.js'
import { canGrantInvitation, canManageInvitations, visibleInvitationRoles } from './invitations.permissions.js'
import type { Workspace } from '../../db/schema/index.js'

// Vòng đời lời mời: docs/TRANSACTION.md mục 6. Mọi thay đổi khóa workspace trước, đọc lại quyền sau khóa.

// Danh sách: owner/admin. Admin chỉ thấy lời mời member/viewer (cả tổng số). Đọc được cả khi nhóm đã lưu trữ.
export async function listWorkspaceInvitations(
  db: Db,
  input: { userId: string; workspaceId: string },
  query: { page: number; limit: number; status: InvitationStatus | 'all' },
): Promise<{ items: InvitationRow[]; total: number }> {
  const role = await findMembershipRole(db, input.workspaceId, input.userId)
  if (!role) throw new ApiError('NOT_FOUND')
  if (!canManageInvitations(role)) throw new ApiError('FORBIDDEN')
  return listInvitations(db, input.workspaceId, { ...query, visibleRoles: visibleInvitationRoles(role) })
}

// Tạo hoặc MỜI LẠI (cùng một thao tác): kết thúc lời mời đang chờ của email đó rồi tạo dòng mới với token mới.
// Token gốc chỉ tồn tại trong bộ nhớ của request này và trong acceptUrl trả về; database chỉ có hash.
export async function createInvitation(
  db: Db,
  input: { userId: string; workspaceId: string; email: string; role: InvitationRole; frontendOrigin: string },
): Promise<{ row: InvitationRow; acceptUrl: string }> {
  const { token, tokenHash } = generateInvitationToken()

  const row = await withWorkspaceLock(db, input, async (tx, { workspace, role: actorRole }) => {
    if (!canManageInvitations(actorRole)) throw new ApiError('FORBIDDEN')
    if (workspace.archivedAt) throw new ApiError('WORKSPACE_ARCHIVED')
    if (!canGrantInvitation(actorRole, input.role)) throw new ApiError('FORBIDDEN')

    if (await isEmailMember(tx, input.workspaceId, input.email)) throw new ApiError('ALREADY_MEMBER')

    // Kiểm quyền trên CẢ lời mời cũ: admin không được dùng "mời lại với vai trò thấp" để thu hồi lời mời admin.
    const previous = await lockPendingByEmail(tx, input.workspaceId, input.email)
    if (previous) {
      if (!canGrantInvitation(actorRole, previous.role)) throw new ApiError('FORBIDDEN')
      await closePending(tx, previous.id)
    }

    const id = await insertInvitation(tx, {
      workspaceId: input.workspaceId,
      email: input.email,
      role: input.role,
      invitedBy: input.userId,
      tokenHash,
    })
    return (await findInvitationRow(tx, input.workspaceId, id))!
  })

  // acceptUrl dựng từ origin frontend đã cấu hình, không bao giờ từ Host hay tham số của request.
  // Token nằm trong fragment (#): trình duyệt không gửi phần này lên máy chủ nên không lọt vào log truy cập.
  return { row, acceptUrl: `${input.frontendOrigin}/invitations/accept#token=${token}` }
}

// Thu hồi: quyền theo VAI TRÒ của lời mời. Thu hồi lời mời đã xử lý xong trả lại nguyên trạng, trừ lời mời đã nhận.
export function revokeInvitation(
  db: Db,
  input: { userId: string; workspaceId: string; invitationId: string },
): Promise<InvitationRow> {
  return withWorkspaceLock(db, input, async (tx, { workspace, role: actorRole }) => {
    if (!canManageInvitations(actorRole)) throw new ApiError('FORBIDDEN')

    const found = await findInvitationRow(tx, input.workspaceId, input.invitationId)
    if (!found) throw new ApiError('NOT_FOUND')
    if (workspace.archivedAt) throw new ApiError('WORKSPACE_ARCHIVED')
    if (!canGrantInvitation(actorRole, found.invitation.role)) throw new ApiError('FORBIDDEN')

    if (found.invitation.status === 'accepted') throw new ApiError('INVITATION_ALREADY_ACCEPTED')
    if (found.invitation.status !== 'pending') return found

    await closePending(tx, found.invitation.id)
    return (await findInvitationRow(tx, input.workspaceId, found.invitation.id))!
  })
}

// Nhận lời mời. Mọi lý do khiến token không dùng được (sai, hết hạn, đã thu hồi/đã nhận, sai tài khoản, người mời mất quyền)
// đều trả cùng INVITATION_INVALID để không lộ lời mời nào tồn tại hay email nào được mời.
export async function acceptInvitation(
  db: Db,
  input: { userId: string; userEmail: string; token: string },
): Promise<{ workspace: Workspace; role: InvitationRole; member: MemberRow }> {
  if (!isTokenFormat(input.token)) throw new ApiError('INVITATION_INVALID')
  const tokenHash = hashToken(input.token)

  // Tra trước khóa chỉ để biết nhóm nào cần khóa; kết luận hợp lệ chỉ lấy từ lần đọc LẠI sau khi đã có khóa.
  const workspaceId = await findWorkspaceIdByTokenHash(db, tokenHash)
  if (!workspaceId) throw new ApiError('INVITATION_INVALID')

  return withTransaction(db, async tx => {
    const workspace = await lockWorkspace(tx, workspaceId)
    const invitation = workspace ? await lockByTokenHash(tx, tokenHash) : null
    if (!workspace || !invitation) throw new ApiError('INVITATION_INVALID')

    if (invitation.status !== 'pending' || invitation.email !== input.userEmail) throw new ApiError('INVITATION_INVALID')

    // Người đã là thành viên: không đổi vai trò, không tiêu thụ lời mời (docs/API.md mục 9).
    if ((await findMembershipRole(tx, workspaceId, input.userId)) !== null) throw new ApiError('ALREADY_MEMBER')

    if (workspace.archivedAt) throw new ApiError('WORKSPACE_ARCHIVED')

    // Người mời phải CÒN quyền cấp vai trò này lúc nhận (có thể đã rời nhóm hoặc bị hạ quyền sau khi mời).
    const inviterRole = await findMembershipRole(tx, workspaceId, invitation.invitedBy)
    if (!inviterRole || !canGrantInvitation(inviterRole, invitation.role)) throw new ApiError('INVITATION_INVALID')

    // Điều kiện còn chờ + chưa quá hạn nằm trong chính câu UPDATE, theo đồng hồ database lúc này.
    if (!(await markAccepted(tx, invitation.id, input.userId))) throw new ApiError('INVITATION_INVALID')

    await insertMembership(tx, { workspaceId, userId: input.userId, role: invitation.role })
    const member = (await findMember(tx, workspaceId, input.userId))!
    return { workspace, role: invitation.role, member }
  })
}

