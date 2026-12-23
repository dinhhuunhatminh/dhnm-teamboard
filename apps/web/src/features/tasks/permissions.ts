import type { Workspace } from '@/features/workspaces/api'

// Chỉ để ẩn/hiện nút cho gọn giao diện. Quyền thật do backend quyết định ở mỗi request (docs/API.md mục 11):
// viewer chỉ xem; owner, admin và member tạo/sửa/lưu trữ/khôi phục được; nhóm lưu trữ thì không ai sửa được.
export function canEditTasks(workspace: Workspace): boolean {
  return !workspace.archivedAt && workspace.role !== 'viewer'
}
