import type { WorkspaceRole } from './roles.js'

// Hình dạng công khai theo docs/API.md mục 3. UserSummary chỉ có id và email: đủ để hiển thị người dùng
// mà không lộ ngày tạo tài khoản hay bất cứ thông tin nào khác.
export type UserSummary = { id: string; email: string }

export type Member = {
  workspaceId: string
  user: UserSummary
  role: WorkspaceRole
  joinedAt: string
}

// Vai trò có thể gán qua đổi vai trò hoặc lời mời. 'owner' bị loại: chuyển owner chỉ qua route riêng.
export const ASSIGNABLE_ROLES = ['admin', 'member', 'viewer'] as const
export type AssignableRole = (typeof ASSIGNABLE_ROLES)[number]
