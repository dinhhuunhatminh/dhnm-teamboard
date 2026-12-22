import type { InvitationRole, WorkspaceRole } from '../../db/schema/index.js'

// Ai được mời / thu hồi lời mời vai trò nào (docs/API.md mục 9):
//   - Owner làm được với mọi vai trò (admin, member, viewer).
//   - Admin chỉ với member và viewer; lời mời vai trò admin chỉ owner quản lý.
//   - Member và viewer không quản lý lời mời.
export function canGrantInvitation(actor: WorkspaceRole, role: InvitationRole): boolean {
  if (actor === 'owner') return true
  return actor === 'admin' && (role === 'member' || role === 'viewer')
}

export function canManageInvitations(actor: WorkspaceRole): boolean {
  return actor === 'owner' || actor === 'admin'
}

// Danh sách lời mời admin được thấy; owner thấy tất cả (undefined = không giới hạn).
export function visibleInvitationRoles(actor: WorkspaceRole): InvitationRole[] | undefined {
  return actor === 'owner' ? undefined : ['member', 'viewer']
}
