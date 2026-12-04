import express from 'express'
import type { Db } from './db/client.js'
import type { DbPool } from './db/pool.js'
import { createErrorHandler, notFoundHandler } from './middleware/error-handlers.js'
import { requestContext, type RequestLogger } from './middleware/request-context.js'
import { securityMiddleware } from './middleware/security.js'
import { authRouter, type SessionCookieConfig } from './modules/auth/auth.routes.js'
import { healthRouter } from './modules/health/health.routes.js'

type AppDeps = {
  pool: DbPool
  // Cần cho các route auth (phiên lưu ở database). Không truyền thì chỉ có route health.
  auth?: { db: Db; sessionCookie: SessionCookieConfig }
  // Origin của frontend được phép gọi API. Mặc định rỗng: mọi thao tác ghi đều bị từ chối (an toàn khi quên cấu hình).
  trustedFrontendOrigins?: readonly string[]
  logRequest?: RequestLogger
  logError?: (requestId: string, error: unknown) => void
  readyTimeoutMs?: number
}

// Tạo app Express từ phụ thuộc truyền vào để test dùng pool giả hoặc database test.
export function createApp({
  pool,
  auth,
  trustedFrontendOrigins = [],
  logRequest = () => {},
  logError = () => {},
  readyTimeoutMs,
}: AppDeps) {
  const app = express()
  app.disable('x-powered-by')

  app.use(requestContext(logRequest))
  app.use('/api', securityMiddleware({ allowedOrigins: trustedFrontendOrigins }))

  app.use('/api/health', healthRouter(pool, readyTimeoutMs))
  if (auth) {
    app.use('/api/auth', authRouter(auth))
  }
  app.use('/api', notFoundHandler)

  app.use(createErrorHandler(logError))
  return app
}
