import { Router, type RequestHandler, type Response } from 'express'
import type { Db } from '../../db/client.js'
import { ApiError } from '../../lib/api-error.js'
import { parseWith } from '../../lib/validate.js'
import { getAuth, loadSession, requireAuth, requireCsrf } from '../../middleware/session.js'
import { toSessionBootstrap, toUserPublic } from './auth.dto.js'
import { changePasswordBodySchema, emptyBodySchema, loginBodySchema, registerBodySchema } from './auth.schemas.js'
import { changePassword, loginUser, logoutEverywhere, logoutSession, registerUser } from './auth.service.js'

export type SessionCookieConfig = { name: string; secure: boolean }

export function authRouter(options: {
  db: Db
  sessionCookie: SessionCookieConfig
  // Giới hạn riêng cho register và login (chung một bộ đếm cho cả hai).
  rateLimit?: RequestHandler
}): Router {
  const { db, sessionCookie } = options
  const router = Router()

  // Gắn ngay trong router (không phải bằng danh sách đường dẫn ở ngoài) để dùng CHÍNH cơ chế khớp đường dẫn
  // của route: Express không phân biệt hoa thường và dấu / cuối nên /auth/LOGIN vẫn vào route login và vẫn bị đếm.
  // Đặt trước loadSession để request bị chặn không tốn truy vấn database.
  if (options.rateLimit) {
    router.post(['/register', '/login', '/change-password'], options.rateLimit)
  }

  // Thuộc tính cookie theo docs/TRANSACTION.md mục 7: HttpOnly (JavaScript không đọc được),
  // SameSite=Lax, Path=/ và KHÔNG đặt Domain (bắt buộc với tiền tố __Host-). Secure theo môi trường.
  const cookieBase = {
    httpOnly: true,
    secure: sessionCookie.secure,
    sameSite: 'lax' as const,
    path: '/',
  }

  function clearSessionCookie(res: Response) {
    res.clearCookie(sessionCookie.name, cookieBase)
  }

  router.use(loadSession({ db, cookieName: sessionCookie.name }))

  router.post('/register', async (req, res) => {
    const body = parseWith(registerBodySchema, req.body)
    const user = await registerUser(db, body)
    res.status(201).json({ data: toUserPublic(user) })
  })

  router.post('/login', async (req, res) => {
    // Đang có phiên hợp lệ thì không âm thầm đổi tài khoản: phải đăng xuất trước.
    if (res.locals.auth) {
      throw new ApiError('ALREADY_AUTHENTICATED')
    }
    const body = parseWith(loginBodySchema, req.body)
    const { user, session, token } = await loginUser(db, body)

    // Chỉ đặt cookie SAU KHI phiên đã commit. Max-Age lấy từ chênh lệch hai mốc của DATABASE
    // (cùng một now()), không phụ thuộc đồng hồ máy chạy Node.
    const maxAgeMs = session.expiresAt.getTime() - session.createdAt.getTime()
    res.cookie(sessionCookie.name, token, { ...cookieBase, maxAge: maxAgeMs })
    res.status(200).json({ data: toSessionBootstrap(user, session) })
  })

  // Reload trang: trả lại user và CSRF token. Không gia hạn phiên, không xoay CSRF token.
  router.get('/session', requireAuth, (req, res) => {
    if (Object.keys(req.query).length > 0) {
      throw new ApiError('VALIDATION_ERROR', [{ path: 'query', message: 'Endpoint này không nhận tham số truy vấn' }])
    }
    const { user, session } = getAuth(res)
    res.json({ data: toSessionBootstrap(user, session) })
  })

  router.post('/logout', requireAuth, requireCsrf, async (req, res) => {
    parseWith(emptyBodySchema, req.body)
    await logoutSession(db, getAuth(res).session.tokenHash)
    clearSessionCookie(res)
    res.status(204).end()
  })

  // Đổi mật khẩu cần mật khẩu hiện tại (chống người lạ dùng máy đang mở sẵn) và hủy mọi phiên khác.
  router.post('/change-password', requireAuth, requireCsrf, async (req, res) => {
    const body = parseWith(changePasswordBodySchema, req.body)
    const { user, session } = getAuth(res)
    await changePassword(db, { user, currentTokenHash: session.tokenHash, ...body })
    res.status(204).end()
  })

  router.post('/logout-all', requireAuth, requireCsrf, async (req, res) => {
    parseWith(emptyBodySchema, req.body)
    await logoutEverywhere(db, getAuth(res).user.id)
    clearSessionCookie(res)
    res.status(204).end()
  })

  return router
}
