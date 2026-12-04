import express from 'express'
import type { DbPool } from './db/pool.js'
import { createErrorHandler, notFoundHandler } from './middleware/error-handlers.js'
import { requestContext, type RequestLogger } from './middleware/request-context.js'
import { healthRouter } from './modules/health/health.routes.js'

type AppDeps = {
  pool: DbPool
  logRequest?: RequestLogger
  logError?: (requestId: string, error: unknown) => void
  readyTimeoutMs?: number
}

// Tạo app Express từ phụ thuộc truyền vào để test dùng pool giả hoặc database test.
export function createApp({ pool, logRequest = () => {}, logError = () => {}, readyTimeoutMs }: AppDeps) {
  const app = express()
  app.disable('x-powered-by')

  app.use(requestContext(logRequest))

  app.use('/api/health', healthRouter(pool, readyTimeoutMs))
  app.use('/api', notFoundHandler)

  app.use(createErrorHandler(logError))
  return app
}
