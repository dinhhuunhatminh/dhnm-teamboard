import type { ActivityItem, TaskStatus } from '@teamboard/contracts'
import { STATUS_LABELS } from '@/features/tasks/labels'

const statusLabel = (value: string | null | undefined) =>
  value && value in STATUS_LABELS ? STATUS_LABELS[value as TaskStatus] : (value ?? '—')

// "2030-01-15" → "15/01/2030" bằng cắt chuỗi (ngày lịch thuần, không đi qua Date/múi giờ).
function dateLabel(value: string | null | undefined): string {
  const match = value?.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  return match ? `${match[3]}/${match[2]}/${match[1]}` : 'không có'
}

// Câu mô tả một sự kiện, KHÔNG gồm tên người thực hiện (giao diện hiển thị riêng). Văn bản thuần, không HTML.
export function describeActivity(item: Pick<ActivityItem, 'type' | 'details'>): string {
  const { details } = item
  switch (item.type) {
    case 'task_created':
      return 'đã tạo công việc'
    case 'status_changed':
      return `đã chuyển trạng thái từ “${statusLabel(details.from)}” sang “${statusLabel(details.to)}”`
    case 'assignee_changed':
      if (!details.to) return `đã bỏ giao việc (trước đó giao cho ${details.from ?? 'một người'})`
      return details.from ? `đã đổi người được giao từ ${details.from} sang ${details.to}` : `đã giao việc cho ${details.to}`
    case 'title_changed':
      return 'đã đổi tiêu đề'
    case 'description_changed':
      return 'đã sửa mô tả'
    case 'due_date_changed':
      return details.to ? `đã đặt hạn ${dateLabel(details.to)}` : `đã bỏ hạn (trước đó ${dateLabel(details.from)})`
    case 'task_archived':
      return 'đã lưu trữ công việc'
    case 'task_restored':
      return 'đã khôi phục công việc'
    case 'comment_added':
      return 'đã bình luận'
    case 'attachment_added':
      return `đã đính kèm tệp “${details.fileName ?? ''}”`
    case 'attachment_removed':
      return `đã xóa tệp “${details.fileName ?? ''}”`
    default:
      // Loại mới từ máy chủ mà giao diện chưa biết: vẫn hiện được, không vỡ.
      return 'đã có một thay đổi'
  }
}
