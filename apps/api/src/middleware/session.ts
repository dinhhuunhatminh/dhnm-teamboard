import { timingSafeEqual } from 'node:crypto'
import type { RequestHandler, Response } from 'express'
import type { Db } from '../db/client.js'
import type { Session, User } from '../db/schema/index.js'
import { sendError } from '../lib/api-error.js'
import { readCookie } from '../lib/cookies.js'
import { findActiveSession } from '../modules/auth/auth.repository.js'
import { hashToken, isTokenFormat } from '../security/tokens.js'

export type AuthContext = { user: User; session: Session }

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

// Đọc cookie phiên và gắn người dùng vào res.locals.auth NẾU phiên còn hiệu lực. Không tự từ chối:
// route công khai vẫn đi qua; route cần đăng nhập thêm requireAuth.
// Lỗi hạ tầng (database) được ném tiếp thành 500, không biến thành 401 giả làm người dùng bị đăng xuất oan.
export function loadSession(options: { db: Db; cookieName: string }): RequestHandler {
  return async (req, res, next) => {
    const token = readCookie(req.headers.cookie, options.cookieName)

    // Giá trị sai dạng bị loại ngay, không tốn truy vấn database.
    if (isTokenFormat(token)) {
      const found = await findActiveSession(options.db, hashToken(token))
      if (found) {
        res.locals.auth = found satisfies AuthContext
      }
    }
    next()
  }
}

export const requireAuth: RequestHandler = (_req, res, next) => {
  if (!res.locals.auth) {
    sendError(res, 'AUTH_REQUIRED')
    return
  }
  next()
}

// Với thao tác ghi: X-CSRF-Token phải khớp csrf_token của CHÍNH phiên này (so sánh hằng thời gian).
// Token đăng nhập trong cookie không thay được CSRF token vì hai giá trị độc lập. Đặt sau requireAuth.
export const requireCsrf: RequestHandler = (req, res, next) => {
  if (SAFE_METHODS.has(req.method)) {
    next()
    return
  }

  const auth = res.locals.auth as AuthContext | undefined
  const supplied = req.headers['x-csrf-token']

  if (!auth || !isTokenFormat(supplied)) {
    sendError(res, 'CSRF_INVALID')
    return
  }

  // Cả hai đều đúng 64 ký tự hex nên cùng độ dài, timingSafeEqual không ném lỗi.
  const a = Buffer.from(supplied)
  const b = Buffer.from(auth.session.csrfToken)
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    sendError(res, 'CSRF_INVALID')
    return
  }
  next()
}

// Dùng trong route đã qua requireAuth để lấy người dùng có kiểu rõ ràng.
export function getAuth(res: Response): AuthContext {
  const auth = res.locals.auth as AuthContext | undefined
  if (!auth) {
    throw new Error('getAuth gọi ở route chưa qua requireAuth')
  }
  return auth
}
