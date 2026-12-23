import { z } from 'zod'
import type { UserSummary } from './member.js'
import { codePoints } from './text.js'

// Quy tắc theo docs/API.md mục 5. Dùng chung với frontend để form và server cùng một chuẩn.
export const TASK_STATUSES = ['todo', 'in_progress', 'done'] as const
export type TaskStatus = (typeof TASK_STATUSES)[number]

export const taskTitleSchema = z
  .string('Vui lòng nhập tiêu đề công việc.')
  .trim()
  .refine(value => codePoints(value) >= 1, 'Vui lòng nhập tiêu đề công việc.')
  .refine(value => codePoints(value) <= 120, 'Tiêu đề tối đa 120 ký tự.')

// Mô tả không trim; xóa mô tả bằng chuỗi rỗng, không dùng null.
export const taskDescriptionSchema = z
  .string('Mô tả phải là chuỗi.')
  .refine(value => codePoints(value) <= 5000, 'Mô tả tối đa 5.000 ký tự.')

export const taskStatusSchema = z.enum(TASK_STATUSES, 'Trạng thái phải là todo, in_progress hoặc done.')

// Ngày lịch thật YYYY-MM-DD, năm 0001–9999. Kiểm bằng số học (không qua Date) nên không lệch ngày theo múi giờ
// và không nhận 2026-02-30.
export function isRealCalendarDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return false
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])]
  if (year < 1 || month < 1 || month > 12 || day < 1) return false
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
  const daysInMonth = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1]!
  return day <= daysInMonth
}

export const dueDateSchema = z
  .string('Hạn phải là ngày dạng YYYY-MM-DD.')
  .refine(isRealCalendarDate, 'Hạn phải là ngày hợp lệ dạng YYYY-MM-DD.')


export type Task = {
  id: string
  workspaceId: string
  projectId: string
  projectName: string
  title: string
  description: string
  status: TaskStatus
  createdBy: UserSummary
  assignee: UserSummary | null
  dueDate: string | null
  // Chỉ nói về cờ lưu trữ riêng của task; effectiveArchived còn tính cả project và nhóm cha đã lưu trữ.
  archivedAt: string | null
  effectiveArchived: boolean
  version: number
  createdAt: string
  updatedAt: string
}
