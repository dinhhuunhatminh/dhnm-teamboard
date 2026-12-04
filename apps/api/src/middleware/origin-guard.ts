import type { RequestHandler } from 'express'
import { sendError } from '../lib/api-error.js'

// Phương thức làm thay đổi dữ liệu. GET/HEAD đọc không đổi trạng thái nên không cần marker và CSRF.
const UNSAFE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

const ALLOW_METHODS = 'GET, POST, PATCH, DELETE, OPTIONS'
const ALLOW_HEADERS = 'Content-Type, X-TeamBoard-Client, X-CSRF-Token'
const EXPOSE_HEADERS = 'X-Request-Id, Retry-After'
const PREFLIGHT_MAX_AGE_SECONDS = '600'

// Lớp bảo vệ đầu tiên (docs/TRANSACTION.md mục 8, docs/API.md mục 2):
// - Origin phải khớp CHÍNH XÁC một origin trong danh sách (không wildcard, không so hậu tố).
// - Thao tác ghi bắt buộc có Origin hợp lệ và X-TeamBoard-Client: web. Thiếu Origin hoặc Origin: null cũng bị từ chối,
//   không có đường tắt cho request "không có header".
// - Preflight OPTIONS chỉ trả chính sách CORS, không chạy nghiệp vụ, không đòi phiên hay CSRF.
// - Chỉ origin hợp lệ mới nhận header CORS; origin lạ không được phản chiếu lại.
export function originGuard(allowedOrigins: readonly string[]): RequestHandler {
  const allowed = new Set(allowedOrigins)

  return (req, res, next) => {
    // Response phụ thuộc Origin nên cache trung gian phải tách theo Origin.
    res.vary('Origin')

    const origin = req.headers.origin
    const isAllowedOrigin = typeof origin === 'string' && allowed.has(origin)

    if (isAllowedOrigin) {
      res.setHeader('Access-Control-Allow-Origin', origin)
      res.setHeader('Access-Control-Allow-Credentials', 'true')
      res.setHeader('Access-Control-Expose-Headers', EXPOSE_HEADERS)
    }

    if (req.method === 'OPTIONS') {
      if (!isAllowedOrigin) {
        sendError(res, 'ORIGIN_NOT_ALLOWED')
        return
      }
      res.setHeader('Access-Control-Allow-Methods', ALLOW_METHODS)
      res.setHeader('Access-Control-Allow-Headers', ALLOW_HEADERS)
      res.setHeader('Access-Control-Max-Age', PREFLIGHT_MAX_AGE_SECONDS)
      res.status(204).end()
      return
    }

    if (UNSAFE_METHODS.has(req.method)) {
      if (!isAllowedOrigin) {
        sendError(res, 'ORIGIN_NOT_ALLOWED')
        return
      }
      if (req.headers['x-teamboard-client'] !== 'web') {
        sendError(res, 'CLIENT_HEADER_REQUIRED')
        return
      }
    } else if (origin !== undefined && !isAllowedOrigin) {
      // GET cùng origin có thể không có Origin; nhưng nếu có Origin lạ thì không phục vụ.
      sendError(res, 'ORIGIN_NOT_ALLOWED')
      return
    }

    next()
  }
}
