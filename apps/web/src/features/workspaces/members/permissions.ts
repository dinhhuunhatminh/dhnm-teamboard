import type { Workspace } from '../api'
import type { AssignableRole, Member } from './api'

// Chỉ để ẩn/hiện nút cho gọn giao diện. Quyền thật do backend quyết định ở mỗi request (docs/API.md mục 8):
// nút hiện sai thì server vẫn từ chối bằng 403. Quy tắc phản chiếu ma trận quyền ở backend (members.service.ts).

// Vai trò mà người xem được phép gán cho người khác.
export function assignableRoles(workspace: Workspace): AssignableRole[] {
  if (workspace.archivedAt) return []
  if (workspace.role === 'owner') return ['admin', 'member', 'viewer']
  if (workspace.role === 'admin') return ['member', 'viewer']
  return []
}

// Đổi vai trò hoặc gỡ: không với chính mình (đã có nút Rời nhóm), không với owner, admin chỉ với member/viewer.
export function canManageMember(workspace: Workspace, member: Member, selfId: string | undefined): boolean {
  if (workspace.archivedAt || member.user.id === selfId || member.role === 'owner') return false
  if (workspace.role === 'owner') return true
  return workspace.role === 'admin' && (member.role === 'member' || member.role === 'viewer')
}

export function canTransferOwnership(workspace: Workspace, member: Member, selfId: string | undefined): boolean {
  return workspace.role === 'owner' && !workspace.archivedAt && member.user.id !== selfId
}

// Owner không rời được: phải chuyển quyền sở hữu trước. Nhóm đã lưu trữ vẫn cho rời.
export function canLeave(workspace: Workspace): boolean {
  return workspace.role !== 'owner'
}
