import express from 'express'
import type { DbPool } from './db/pool.js'
import { createErrorHandler, notFoundHandler } from './middleware/error-handlers.js'
import { requestContext, type RequestLogger } from './middleware/request-context.js'
import { securityMiddleware } from './middleware/security.js'
import { healthRouter } from './modules/health/health.routes.js'

type AppDeps = {
  pool: DbPool
  // Origin của frontend được phép gọi API. Mặc định rỗng: mọi thao tác ghi đều bị từ chối (an toàn khi quên cấu hình).
  trustedFrontendOrigins?: readonly string[]
  logRequest?: RequestLogger
  logError?: (requestId: string, error: unknown) => void
  readyTimeoutMs?: number
}

// Tạo app Express từ phụ thuộc truyền vào để test dùng pool giả hoặc database test.
export function createApp({
  pool,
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
  app.use('/api', notFoundHandler)

  app.use(createErrorHandler(logError))
  return app
}
