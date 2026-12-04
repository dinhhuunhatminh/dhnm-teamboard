import type { RequestHandler } from 'express'
import { jsonBody } from './json-body.js'
import { originGuard } from './origin-guard.js'

// Các lớp bảo vệ áp cho MỌI request /api, theo thứ tự:
//   1. Origin/CORS/marker  2. giới hạn tần suất  3. kiểu và nội dung JSON.
// Giới hạn tần suất đứng SAU Origin để response 429 vẫn có header CORS (nếu không trình duyệt không đọc được
// lý do) và đứng TRƯỚC việc đọc body để request sắp bị chặn không tốn CPU phân tích JSON.
// Phiên và CSRF áp theo từng route (middleware/session.ts) vì có route công khai như health, register, login.
export function securityMiddleware(options: {
  allowedOrigins: readonly string[]
  rateLimiters?: readonly RequestHandler[]
}): RequestHandler[] {
  return [originGuard(options.allowedOrigins), ...(options.rateLimiters ?? []), ...jsonBody]
}
