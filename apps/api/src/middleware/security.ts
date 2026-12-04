import type { RequestHandler } from 'express'
import { jsonBody } from './json-body.js'
import { originGuard } from './origin-guard.js'

// Các lớp bảo vệ áp cho MỌI request /api, theo thứ tự: Origin/CORS/marker → kiểu và nội dung JSON.
// Phiên và CSRF áp theo từng route (middleware/session.ts) vì có route công khai như health, register, login.
export function securityMiddleware(options: { allowedOrigins: readonly string[] }): RequestHandler[] {
  return [originGuard(options.allowedOrigins), ...jsonBody]
}
