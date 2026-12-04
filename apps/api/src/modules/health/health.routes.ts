import { Router } from 'express'
import type { DbPool } from '../../db/pool.js'
import { sendError } from '../../lib/api-error.js'

const DEFAULT_READY_TIMEOUT_MS = 2000

export function healthRouter(pool: DbPool, readyTimeoutMs = DEFAULT_READY_TIMEOUT_MS): Router {
  const router = Router()

  // Liveness: chỉ cho biết tiến trình còn sống, không đụng database.
  router.get('/live', (_req, res) => {
    res.json({ data: { ok: true } })
  })

  // Readiness: kiểm database trả lời được trong thời hạn. Chưa kiểm schema vì chưa có migration.
  router.get('/ready', async (_req, res) => {
    let timer: NodeJS.Timeout | undefined
    try {
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('timeout')), readyTimeoutMs)
      })
      await Promise.race([pool.query('SELECT 1'), timeout])
      res.json({ data: { ok: true } })
    } catch {
      // Không lộ chi tiết lỗi kết nối cho client.
      sendError(res, 503, 'TEMPORARILY_UNAVAILABLE')
    } finally {
      clearTimeout(timer)
    }
  })

  return router
}
