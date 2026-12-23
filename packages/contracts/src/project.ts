import { z } from 'zod'
import { codePoints } from './text.js'
import type { UserSummary } from './member.js'

// Quy tắc theo docs/API.md mục 5. Dùng chung với frontend để form và server cùng một chuẩn.
export const projectNameSchema = z
  .string('Vui lòng nhập tên dự án.')
  .trim()
  .refine(value => codePoints(value) >= 1, 'Vui lòng nhập tên dự án.')
  .refine(value => codePoints(value) <= 100, 'Tên dự án tối đa 100 ký tự.')

// Mô tả không trim (giữ nguyên xuống dòng/khoảng trắng người dùng gõ); xóa mô tả bằng chuỗi rỗng, không dùng null.
export const projectDescriptionSchema = z
  .string('Mô tả phải là chuỗi.')
  .refine(value => codePoints(value) <= 2000, 'Mô tả tối đa 2.000 ký tự.')

// Version là số nguyên JSON 1..2147483647 (kiểu integer của PostgreSQL); không nhận chuỗi, số thực hay số âm.
export const versionSchema = z
  .number('Version phải là số nguyên.')
  .int('Version phải là số nguyên.')
  .min(1, 'Version không hợp lệ.')
  .max(2_147_483_647, 'Version không hợp lệ.')

export type Project = {
  id: string
  workspaceId: string
  name: string
  description: string
  createdBy: UserSummary
  // Chỉ nói về cờ lưu trữ riêng của project; effectiveArchived còn tính cả nhóm cha đã lưu trữ.
  archivedAt: string | null
  effectiveArchived: boolean
  version: number
  createdAt: string
  updatedAt: string
}
