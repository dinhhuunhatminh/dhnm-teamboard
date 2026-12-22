import type { Workspace, WorkspaceRole } from './api'

export const ROLE_LABELS: Record<WorkspaceRole, string> = {
  owner: 'Chủ sở hữu',
  admin: 'Quản trị viên',
  member: 'Thành viên',
  viewer: 'Người xem',
}

// Chỉ để ẩn/hiện nút cho gọn giao diện. Quyền thật do backend quyết định ở mỗi request
// (docs/API.md mục 8): nút hiện sai thì server vẫn từ chối bằng 403.
export function canRename(workspace: Workspace): boolean {
  return !workspace.archivedAt && (workspace.role === 'owner' || workspace.role === 'admin')
}

export function canArchive(workspace: Workspace): boolean {
  return !workspace.archivedAt && workspace.role === 'owner'
}

export function canRestore(workspace: Workspace): boolean {
  return Boolean(workspace.archivedAt) && workspace.role === 'owner'
}
