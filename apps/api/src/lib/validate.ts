import type { z } from 'zod'
import { ApiError, type FieldError } from './api-error.js'

// Đổi lỗi Zod thành danh sách {path, message}. Chỉ lấy TÊN field và thông báo do schema đặt,
// không bao giờ echo giá trị người dùng nhập (đặc biệt là mật khẩu). Mỗi field báo một lỗi đầu tiên.
function fieldsFromZod(error: z.ZodError): FieldError[] {
  const fields = new Map<string, string>()

  for (const issue of error.issues) {
    if (issue.code === 'unrecognized_keys') {
      // Field ngoài danh sách bị từ chối thay vì âm thầm bỏ qua (docs/API.md mục 1).
      for (const key of issue.keys) {
        const path = [...issue.path, key].join('.')
        if (!fields.has(path)) fields.set(path, 'Field này không được chấp nhận')
      }
      continue
    }
    const path = issue.path.join('.') || 'body'
    if (!fields.has(path)) fields.set(path, issue.message)
  }

  return [...fields].map(([path, message]) => ({ path, message }))
}

// Kiểm dữ liệu vào bằng schema; sai thì ném ApiError VALIDATION_ERROR kèm fields.
export function parseWith<T extends z.ZodType>(schema: T, data: unknown): z.output<T> {
  const result = schema.safeParse(data)
  if (result.success) return result.data
  throw new ApiError('VALIDATION_ERROR', fieldsFromZod(result.error))
}
