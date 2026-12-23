import type { Workspace } from '@/features/workspaces/api'

// Chỉ để ẩn/hiện nút cho gọn giao diện. Quyền thật do backend quyết định ở mỗi request (docs/API.md mục 10):
// nút hiện sai thì server vẫn từ chối bằng 403.
export function canManageProjects(workspace: Workspace): boolean {
  return !workspace.archivedAt && (workspace.role === 'owner' || workspace.role === 'admin')
}
