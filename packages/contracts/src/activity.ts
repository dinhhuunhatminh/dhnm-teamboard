import type { UserSummary } from './member.js'

// Nhật ký hoạt động của công việc (docs/MO-RONG.md mục 6). Chỉ ghi sự kiện đã xảy ra, không sửa/xóa được qua API.
export const ACTIVITY_TYPES = [
  'task_created',
  'status_changed',
  'assignee_changed',
  'title_changed',
  'description_changed',
  'due_date_changed',
  'task_archived',
  'task_restored',
  'comment_added',
  'attachment_added',
  'attachment_removed',
] as const
export type ActivityType = (typeof ACTIVITY_TYPES)[number]

// Chi tiết là các chuỗi ngắn đã chụp tại thời điểm xảy ra (email, tên tệp, trạng thái, ngày). Không có nội dung mô tả/bình luận.
export type ActivityDetails = { from?: string | null; to?: string | null; fileName?: string; title?: string }

export type ActivityItem = {
  id: string
  type: ActivityType
  actor: UserSummary
  taskId: string
  taskTitle: string
  details: ActivityDetails
  createdAt: string
}

// Bảng tổng quan của nhóm (docs/MO-RONG.md mục 7): chỉ tính việc đang hoạt động (chưa lưu trữ, dự án chưa lưu trữ).
export type WorkspaceSummary = {
  projects: number
  tasks: { todo: number; inProgress: number; done: number; total: number }
  // Có hạn trước ngày `today` và chưa hoàn thành.
  overdue: number
  // Chưa giao cho ai và chưa hoàn thành.
  unassigned: number
  mine: { open: number; overdue: number }
}
