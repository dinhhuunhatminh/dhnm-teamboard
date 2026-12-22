import { ROLE_LABELS } from '../roles'
import type { WorkspaceRole } from '../api'

// Nhãn nhỏ cạnh tên nhóm. Thông tin nằm trong CHỮ (không chỉ màu) để không phụ thuộc khả năng phân biệt màu.
export function RoleBadge({ role }: { role: WorkspaceRole }) {
  return (
    <span className="inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium">
      {ROLE_LABELS[role]}
    </span>
  )
}

export function ArchivedBadge() {
  return (
    <span className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
      Đã lưu trữ
    </span>
  )
}
