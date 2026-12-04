import { randomUUID } from 'node:crypto'
import type { RequestHandler } from 'express'

export type RequestLogger = (entry: {
  requestId: string
  method: string
  path: string
  status: number
  durationMs: number
}) => void

// Gắn X-Request-Id, đặt no-store cho response API và ghi log theo docs/THIET-KE.md NFR-09:
// chỉ id, method, path BỎ query, status, thời gian. Không ghi body, cookie, token.
export function requestContext(log: RequestLogger): RequestHandler {
  return (req, res, next) => {
    const requestId = randomUUID()
    const startedAt = process.hrtime.bigint()
    // Lấy path đầy đủ ngay từ đầu và bỏ query: req.path chỉ còn phần sau điểm gắn router khi xử lý xong.
    const path = req.originalUrl.split('?')[0]!

    res.locals.requestId = requestId
    res.setHeader('X-Request-Id', requestId)
    res.setHeader('Cache-Control', 'no-store')

    res.on('finish', () => {
      log({
        requestId,
        method: req.method,
        path,
        status: res.statusCode,
        durationMs: Number(process.hrtime.bigint() - startedAt) / 1e6,
      })
    })

    next()
  }
}
