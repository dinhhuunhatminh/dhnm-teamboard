import type { Invitation as InvitationPublic } from '@teamboard/contracts'
import type { InvitationRow } from './invitations.repository.js'
import { canGrantInvitation } from './invitations.permissions.js'

// canAccept tính tại LÚC ĐỌC (docs/API.md mục 3): còn chờ, chưa quá hạn, nhóm hoạt động và người mời vẫn còn đủ quyền
// cấp vai trò đó. Với danh sách quản trị nó mô tả điều kiện của lời mời, không khẳng định người xem là người nhận.
// Không bao giờ có token hay tokenHash.
export function toInvitation(row: InvitationRow, now: Date): InvitationPublic {
  const { invitation } = row
  const canAccept =
    invitation.status === 'pending' &&
    invitation.expiresAt.getTime() > now.getTime() &&
    row.workspaceArchivedAt === null &&
    row.inviterRole !== null &&
    canGrantInvitation(row.inviterRole, invitation.role)

  return {
    id: invitation.id,
    workspaceId: invitation.workspaceId,
    email: invitation.email,
    role: invitation.role,
    invitedBy: { id: invitation.invitedBy, email: row.inviterEmail },
    status: invitation.status,
    createdAt: invitation.createdAt.toISOString(),
    expiresAt: invitation.expiresAt.toISOString(),
    resolvedAt: invitation.resolvedAt ? invitation.resolvedAt.toISOString() : null,
    acceptedBy:
      invitation.acceptedBy && row.acceptedByEmail
        ? { id: invitation.acceptedBy, email: row.acceptedByEmail }
        : null,
    canAccept,
  }
}
