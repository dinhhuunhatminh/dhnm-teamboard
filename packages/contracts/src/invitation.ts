import { z } from 'zod'
import { emailSchema } from './auth.js'
import { ASSIGNABLE_ROLES, type AssignableRole, type UserSummary } from './member.js'

export const INVITATION_STATUSES = ['pending', 'accepted', 'revoked', 'expired'] as const
export type InvitationStatus = (typeof INVITATION_STATUSES)[number]

// Hình dạng công khai theo docs/API.md mục 3. Không bao giờ có token hay tokenHash.
export type Invitation = {
  id: string
  workspaceId: string
  email: string
  role: AssignableRole
  invitedBy: UserSummary
  // Trạng thái lưu trong database: KHÔNG tự đổi khi thời gian trôi. Lời mời quá hạn vẫn là 'pending' cho tới khi bị xử lý.
  status: InvitationStatus
  createdAt: string
  expiresAt: string
  resolvedAt: string | null
  acceptedBy: UserSummary | null
  // Tính tại lúc đọc: còn chờ, chưa hết hạn, nhóm hoạt động và người mời còn đủ quyền.
  canAccept: boolean
}

// Kết quả tạo lời mời: token nằm trong acceptUrl và chỉ xuất hiện đúng một lần này.
export type CreatedInvitation = { invitation: Invitation; acceptUrl: string }

export const createInvitationBodySchema = z.strictObject({
  email: emailSchema,
  role: z.enum(ASSIGNABLE_ROLES, 'Vai trò phải là admin, member hoặc viewer.'),
})

// Token mời: 32 byte ngẫu nhiên mã hóa hex (64 ký tự), đi trong fragment của URL nên không vào log máy chủ.
export const invitationTokenSchema = z.string('Thiếu mã lời mời.')
