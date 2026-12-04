import type { ErrorRequestHandler, RequestHandler } from 'express'
import { ApiError, sendError, type ApiErrorCode } from '../lib/api-error.js'

// Đường API không tồn tại trả JSON, không bao giờ trả HTML (docs/API.md mục 1).
export const notFoundHandler: RequestHandler = (_req, res) => {
  sendError(res, 'NOT_FOUND')
}

// Lỗi do express.json (body-parser) ném ra, nhận diện bằng error.type. Không echo nội dung body vào thông báo.
function bodyParserErrorCode(error: unknown): ApiErrorCode | null {
  const type = (error as { type?: unknown } | null)?.type
  switch (type) {
    case 'entity.too.large':
      return 'BODY_TOO_LARGE'
    case 'entity.parse.failed':
    case 'request.aborted':
    case 'request.size.invalid':
      return 'INVALID_JSON'
    case 'encoding.unsupported':
    case 'charset.unsupported':
      return 'UNSUPPORTED_MEDIA_TYPE'
    default:
      return null
  }
}

// Lỗi không lường trước: client chỉ nhận thông báo chung; chi tiết ở log nội bộ kèm request id.
export function createErrorHandler(logError: (requestId: string, error: unknown) => void): ErrorRequestHandler {
  return (error, _req, res, next) => {
    if (res.headersSent) {
      next(error)
      return
    }

    // Lỗi nghiệp vụ đã lường trước (validation, đăng nhập sai, email trùng...) không phải sự cố: không ghi log lỗi.
    if (error instanceof ApiError) {
      sendError(res, error.code, error.fields ? { fields: error.fields } : undefined)
      return
    }

    const clientErrorCode = bodyParserErrorCode(error)
    if (clientErrorCode) {
      sendError(res, clientErrorCode)
      return
    }

    logError(res.locals.requestId as string, error)
    sendError(res, 'INTERNAL_ERROR')
  }
}
