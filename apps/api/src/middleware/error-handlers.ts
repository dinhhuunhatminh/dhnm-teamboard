import type { ErrorRequestHandler, RequestHandler } from 'express'
import { sendError } from '../lib/api-error.js'

// Đường API không tồn tại trả JSON, không bao giờ trả HTML (docs/API.md mục 1).
export const notFoundHandler: RequestHandler = (_req, res) => {
  sendError(res, 404, 'NOT_FOUND')
}

// Lỗi không lường trước: client chỉ nhận thông báo chung; chi tiết ở log nội bộ kèm request id.
export function createErrorHandler(logError: (requestId: string, error: unknown) => void): ErrorRequestHandler {
  return (error, _req, res, next) => {
    if (res.headersSent) {
      next(error)
      return
    }
    logError(res.locals.requestId as string, error)
    sendError(res, 500, 'INTERNAL_ERROR')
  }
}
