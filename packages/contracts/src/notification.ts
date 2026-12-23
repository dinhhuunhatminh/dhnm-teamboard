import type { UserSummary } from './member.js'

export const NOTIFICATION_TYPES = ['task_assigned', 'comment_added'] as const
export type NotificationType = (typeof NOTIFICATION_TYPES)[number]

// Thông báo của người đang đăng nhập. Chỉ hiện khi họ còn là thành viên của nhóm chứa công việc.
export type AppNotification = {
  id: string
  type: NotificationType
  workspaceId: string
  taskId: string
  taskTitle: string
  projectId: string
  projectName: string
  actor: UserSummary
  readAt: string | null
  createdAt: string
}
