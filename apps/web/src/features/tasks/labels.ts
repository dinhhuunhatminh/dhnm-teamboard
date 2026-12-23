import type { TaskStatus } from '@teamboard/contracts'

export const STATUS_LABELS: Record<TaskStatus, string> = {
  todo: 'Cần làm',
  in_progress: 'Đang làm',
  done: 'Hoàn thành',
}

// Ngày hôm nay theo giờ máy người dùng, dạng YYYY-MM-DD. Hạn là ngày lịch thuần nên so sánh bằng chuỗi,
// không đi qua Date/múi giờ của hạn.
export function todayLocal(now = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

// "dd/mm/yyyy" từ YYYY-MM-DD bằng cắt chuỗi: không dựng Date nên không lệch ngày theo múi giờ.
export function formatDueDate(value: string): string {
  const [year, month, day] = value.split('-')
  return `${day}/${month}/${year}`
}
