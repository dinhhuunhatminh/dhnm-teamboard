import type { AssignableRole } from '@teamboard/contracts'
import type { Db } from '../../db/client.js'
import type { WorkspaceRole } from '../../db/schema/index.js'
import { ApiError } from '../../lib/api-error.js'
import {
  deleteMembership,
  findMember,
  listMembers,
  setMemberRole,
  type MemberRow,
} from './members.repository.js'
import { recordActivity } from '../activity/activity.service.js'
import { unassignTasksOfMember } from '../tasks/tasks.repository.js'
import type { Tx } from '../../db/transaction.js'
import { withWorkspaceLock } from './workspaces.lock.js'
import { findWorkspaceForUser } from './workspaces.repository.js'

// Ma trận quyền (docs/API.md mục 8), ký hiệu: owner > admin > member > viewer.
//   - Owner đổi/xóa được mọi người KHÔNG phải owner; mọi vai trò admin/member/viewer đều gán được.
//   - Admin chỉ đụng được member và viewer, và chỉ gán được member/viewer (không tự tạo thêm admin).
//   - Owner không bị đổi hay xóa qua các route này: muốn đổi chủ phải dùng transfer-owner.
//   - Tự xóa mình đi qua route leave riêng.

export async function listWorkspaceMembers(
  db: Db,
  userId: string,
  workspaceId: string,
  query: { page: number; limit: number; role?: WorkspaceRole | undefined },
) {
  // Đọc: mọi thành viên (kể cả viewer, kể cả nhóm đã lưu trữ). Người ngoài nhóm và nhóm không tồn tại cùng 404.
  const found = await findWorkspaceForUser(db, workspaceId, userId)
  if (!found) throw new ApiError('NOT_FOUND')
  return listMembers(db, workspaceId, query)
}

function canManage(actor: WorkspaceRole, target: WorkspaceRole): boolean {
  if (target === 'owner') return false
  if (actor === 'owner') return true
  return actor === 'admin' && (target === 'member' || target === 'viewer')
}

function canGrant(actor: WorkspaceRole, role: AssignableRole): boolean {
  return actor === 'owner' || (actor === 'admin' && (role === 'member' || role === 'viewer'))
}

// Thứ tự kiểm lỗi (docs/API.md mục 4): membership của người gọi (404) → quyền quản lý (403) → target có trong nhóm
// (404, chỉ lộ cho người đã đủ quyền) → nhóm còn hoạt động (409) → luật riêng của target (409/403) → mới ghi.
// Bỏ giao việc của một người và ghi vào lịch sử từng công việc, để không có việc nào "tự mất người làm".
async function unassignWithHistory(tx: Tx, workspaceId: string, actorId: string, member: MemberRow): Promise<void> {
  for (const taskId of await unassignTasksOfMember(tx, workspaceId, member.userId)) {
    await recordActivity(tx, { workspaceId, taskId, actorId, type: 'assignee_changed', details: { from: member.email, to: null } })
  }
}

export function changeMemberRole(
  db: Db,
  input: { userId: string; workspaceId: string; targetUserId: string; role: AssignableRole },
): Promise<MemberRow> {
  return withWorkspaceLock(db, input, async (tx, { workspace, role: actorRole }) => {
    if (actorRole !== 'owner' && actorRole !== 'admin') throw new ApiError('FORBIDDEN')

    const target = await findMember(tx, input.workspaceId, input.targetUserId)
    if (!target) throw new ApiError('NOT_FOUND')
    if (workspace.archivedAt) throw new ApiError('WORKSPACE_ARCHIVED')

    if (target.role === 'owner') throw new ApiError('OWNER_TRANSFER_REQUIRED')
    if (!canManage(actorRole, target.role) || !canGrant(actorRole, input.role)) throw new ApiError('FORBIDDEN')

    // Gửi đúng vai trò hiện tại: thành công, không đổi gì (joinedAt giữ nguyên).
    if (target.role === input.role) return target

    // Hạ xuống viewer: viewer không được nhận việc, nên bỏ assignee mọi task của người đó cùng transaction
    // (docs/TRANSACTION.md mục 4). FK không tự chặn vì vai trò không nằm trong khóa FK. Lên admin/member thì giữ nguyên.
    if (input.role === 'viewer') await unassignWithHistory(tx, input.workspaceId, input.userId, target)
    await setMemberRole(tx, input.workspaceId, input.targetUserId, input.role)
    return { ...target, role: input.role }
  })
}

export function removeMember(
  db: Db,
  input: { userId: string; workspaceId: string; targetUserId: string },
): Promise<void> {
  return withWorkspaceLock(db, input, async (tx, { workspace, role: actorRole }) => {
    // Tự xóa mình luôn nhận hướng dẫn dùng route leave, kể cả viewer: không lộ gì vì đây là chính họ.
    if (input.userId === input.targetUserId) throw new ApiError('USE_LEAVE_ENDPOINT')
    if (actorRole !== 'owner' && actorRole !== 'admin') throw new ApiError('FORBIDDEN')

    const target = await findMember(tx, input.workspaceId, input.targetUserId)
    if (!target) throw new ApiError('NOT_FOUND')
    if (workspace.archivedAt) throw new ApiError('WORKSPACE_ARCHIVED')

    if (target.role === 'owner') throw new ApiError('OWNER_TRANSFER_REQUIRED')
    if (!canManage(actorRole, target.role)) throw new ApiError('FORBIDDEN')

    // Bỏ assignee mọi task của người bị gỡ (kể cả task/project đã lưu trữ) TRƯỚC khi xóa membership: FK RESTRICT
    // sẽ chặn xóa nếu còn sót, và lỗi ở bước sau thì rollback cả hai.
    await unassignWithHistory(tx, input.workspaceId, input.userId, target)
    await deleteMembership(tx, input.workspaceId, input.targetUserId)
  })
}

// Tự rời nhóm: cho mọi vai trò trừ owner, kể cả khi nhóm đã lưu trữ (rời không làm thay đổi nội dung nhóm).
export function leaveWorkspace(db: Db, input: { userId: string; workspaceId: string }): Promise<void> {
  return withWorkspaceLock(db, input, async (tx, { role }) => {
    if (role === 'owner') throw new ApiError('OWNER_TRANSFER_REQUIRED')
    const self = (await findMember(tx, input.workspaceId, input.userId))!
    await unassignWithHistory(tx, input.workspaceId, input.userId, self)
    await deleteMembership(tx, input.workspaceId, input.userId)
  })
}

// Chuyển quyền sở hữu: hạ owner cũ xuống admin rồi nâng người nhận lên owner, cùng một transaction.
// Hạ trước nâng sau vì partial unique index chỉ cho một owner tại mỗi câu lệnh.
export function transferOwner(
  db: Db,
  input: { userId: string; workspaceId: string; targetUserId: string },
) {
  return withWorkspaceLock(db, input, async (tx, { workspace, role }) => {
    if (role !== 'owner') throw new ApiError('FORBIDDEN')
    if (workspace.archivedAt) throw new ApiError('WORKSPACE_ARCHIVED')
    if (input.targetUserId === input.userId) throw new ApiError('OWNER_UNCHANGED')

    const target = await findMember(tx, input.workspaceId, input.targetUserId)
    if (!target) throw new ApiError('NOT_FOUND')

    await setMemberRole(tx, input.workspaceId, input.userId, 'admin')
    await setMemberRole(tx, input.workspaceId, input.targetUserId, 'owner')
    return { workspace, actorRole: 'admin' as const, owner: { ...target, role: 'owner' as const } }
  })
}

