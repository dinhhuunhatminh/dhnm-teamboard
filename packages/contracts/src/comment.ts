import { z } from 'zod'
import type { UserSummary } from './member.js'
import { codePoints } from './text.js'

// Bình luận: văn bản thuần 1–2.000 ký tự (trim). Giao diện hiển thị như văn bản, không chạy HTML/Markdown.
export const commentBodySchema = z
  .string('Vui lòng nhập nội dung bình luận.')
  .trim()
  .refine(value => codePoints(value) >= 1, 'Vui lòng nhập nội dung bình luận.')
  .refine(value => codePoints(value) <= 2000, 'Bình luận tối đa 2.000 ký tự.')

export type TaskComment = {
  id: string
  taskId: string
  author: UserSummary
  body: string
  // null = chưa từng sửa.
  editedAt: string | null
  createdAt: string
}
