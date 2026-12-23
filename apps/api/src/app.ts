import express from 'express'
import type { Db } from './db/client.js'
import type { DbPool } from './db/pool.js'
import { createErrorHandler, notFoundHandler } from './middleware/error-handlers.js'
import {
  DEFAULT_AUTH_PER_MINUTE,
  DEFAULT_GENERAL_PER_MINUTE,
  createRateLimiter,
  isHealthPath,
} from './middleware/rate-limit.js'
import { requestContext, type RequestLogger } from './middleware/request-context.js'
import { securityMiddleware } from './middleware/security.js'
import { authRouter, type SessionCookieConfig } from './modules/auth/auth.routes.js'
import { notificationsRouter } from './modules/notifications/notifications.routes.js'
import { invitationsRouter } from './modules/invitations/invitations.routes.js'
import { healthRouter } from './modules/health/health.routes.js'
import { workspacesRouter } from './modules/workspaces/workspaces.routes.js'

type AppDeps = {
  pool: DbPool
  // Cần cho các route auth (phiên lưu ở database). Không truyền thì chỉ có route health.
  auth?: { db: Db; sessionCookie: SessionCookieConfig }
  // Origin của frontend được phép gọi API. Mặc định rỗng: mọi thao tác ghi đều bị từ chối (an toàn khi quên cấu hình).
  trustedFrontendOrigins?: readonly string[]
  // Số lớp reverse proxy đứng trước server. Mặc định 0: không tin X-Forwarded-For nên không giả mạo IP được.
  trustProxy?: number
  rateLimit?: { generalPerMinute: number; authPerMinute: number }
  logRequest?: RequestLogger
  logError?: (requestId: string, error: unknown) => void
  readyTimeoutMs?: number
  // Thư mục lưu nội dung tệp đính kèm. Mặc định ./uploads (gitignore); test truyền thư mục tạm.
  uploadDir?: string
}

// Tạo app Express từ phụ thuộc truyền vào để test dùng pool giả hoặc database test.
export function createApp({
  pool,
  auth,
  trustedFrontendOrigins = [],
  trustProxy = 0,
  rateLimit = { generalPerMinute: DEFAULT_GENERAL_PER_MINUTE, authPerMinute: DEFAULT_AUTH_PER_MINUTE },
  logRequest = () => {},
  logError = () => {},
  readyTimeoutMs,
  uploadDir = 'uploads',
}: AppDeps) {
  const app = express()
  app.disable('x-powered-by')
  // Response API riêng tư không dùng ETag ở MVP (docs/API.md mục 1); Cache-Control: no-store đã đặt ở requestContext.
  app.set('etag', false)
  // req.ip (dùng làm khóa giới hạn tần suất) chỉ lấy từ X-Forwarded-For khi có proxy tin cậy.
  app.set('trust proxy', trustProxy)

  const generalLimiter = createRateLimiter({ limit: rateLimit.generalPerMinute, skip: isHealthPath })
  const authLimiter = createRateLimiter({ limit: rateLimit.authPerMinute })

  app.use(requestContext(logRequest))
  app.use('/api', securityMiddleware({ allowedOrigins: trustedFrontendOrigins, rateLimiters: [generalLimiter] }))

  app.use('/api/health', healthRouter(pool, readyTimeoutMs))
  if (auth) {
    app.use('/api/auth', authRouter({ ...auth, rateLimit: authLimiter }))
    // Link mời luôn trỏ về origin frontend ĐẦU TIÊN trong danh sách tin cậy (cấu hình, không lấy từ request).
    const frontendOrigin = trustedFrontendOrigins[0] ?? ''
    app.use('/api/workspaces', workspacesRouter({ db: auth.db, cookieName: auth.sessionCookie.name, frontendOrigin, uploadDir }))
    app.use('/api/invitations', invitationsRouter({ db: auth.db, cookieName: auth.sessionCookie.name }))
    app.use('/api/notifications', notificationsRouter({ db: auth.db, cookieName: auth.sessionCookie.name }))
  }
  app.use('/api', notFoundHandler)

  app.use(createErrorHandler(logError))
  return app
}
