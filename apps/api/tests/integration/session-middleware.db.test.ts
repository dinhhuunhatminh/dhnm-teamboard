import { existsSync } from 'node:fs'
import express from 'express'
import request from 'supertest'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { createDb } from '../../src/db/client.js'
import { createPool } from '../../src/db/pool.js'
import { createErrorHandler, notFoundHandler } from '../../src/middleware/error-handlers.js'
import { requestContext } from '../../src/middleware/request-context.js'
import { securityMiddleware } from '../../src/middleware/security.js'
import { getAuth, loadSession, requireAuth, requireCsrf } from '../../src/middleware/session.js'
import { createSession, createUser, deleteSession } from '../../src/modules/auth/auth.repository.js'
import { generateCsrfToken, generateSessionToken } from '../../src/security/tokens.js'

if (existsSync('.env')) {
  process.loadEnvFile('.env')
}

const testDatabaseUrl = process.env.TEST_DATABASE_URL

const SUFFIX = '@session-mw-test.example'
const ORIGIN = 'https://app.example.com'
const COOKIE = 'teamboard_session_dev'
const hash = 'scrypt$demo$khong-phai-hash-that'

describe.skipIf(!testDatabaseUrl)('middleware phiên và CSRF với PostgreSQL thật', () => {
  const pool = createPool(testDatabaseUrl ?? 'postgres://invalid')
  const db = createDb(pool)

  function buildApp(withDb = db) {
    const app = express()
    app.use(requestContext(() => {}))
    app.use('/api', securityMiddleware({ allowedOrigins: [ORIGIN] }))
    app.use('/api', loadSession({ db: withDb, cookieName: COOKIE }))

    // Route công khai: đi qua loadSession nhưng không bắt đăng nhập.
    app.get('/api/t/public', (_req, res) => {
      res.json({ data: { loggedIn: Boolean(res.locals.auth) } })
    })
    app.get('/api/t/me', requireAuth, (_req, res) => {
      res.json({ data: { email: getAuth(res).user.email } })
    })
    app.post('/api/t/act', requireAuth, requireCsrf, (_req, res) => {
      res.json({ data: { acted: true } })
    })

    app.use('/api', notFoundHandler)
    app.use(createErrorHandler(() => {}))
    return app
  }

  async function login(label: string) {
    const user = await createUser(db, { email: `${label}${SUFFIX}`, passwordHash: hash })
    const { token, tokenHash } = generateSessionToken()
    const csrfToken = generateCsrfToken()
    await createSession(db, { userId: user.id, tokenHash, csrfToken })
    return { user, token, tokenHash, csrfToken }
  }

  const cookie = (token: string) => `${COOKIE}=${token}`
  const writeHeaders = { Origin: ORIGIN, 'X-TeamBoard-Client': 'web', 'Content-Type': 'application/json' }

  beforeAll(async () => {
    const { rows } = await pool.query<{ db: string }>('SELECT current_database() AS db')
    expect(rows[0]!.db).toMatch(/^teamboard_.*_test$/)
  })

  afterEach(async () => {
    await pool.query('DELETE FROM users WHERE email LIKE $1', [`%${SUFFIX}`])
  })

  afterAll(async () => {
    await pool.end()
  })

  describe('đọc cookie phiên (requireAuth)', () => {
    it('cookie hợp lệ: 200 và đúng người dùng', async () => {
      const { token } = await login('hopley')
      const res = await request(buildApp()).get('/api/t/me').set('Cookie', cookie(token))

      expect(res.status).toBe(200)
      expect(res.body).toEqual({ data: { email: `hopley${SUFFIX}` } })
    })

    it('không có cookie: 401 AUTH_REQUIRED', async () => {
      const res = await request(buildApp()).get('/api/t/me')

      expect(res.status).toBe(401)
      expect(res.body.error.code).toBe('AUTH_REQUIRED')
    })

    it('route công khai vẫn truy cập được khi chưa đăng nhập và nhận biết khi đã đăng nhập', async () => {
      const { token } = await login('congkhai')
      const app = buildApp()

      expect((await request(app).get('/api/t/public')).body.data.loggedIn).toBe(false)
      expect((await request(app).get('/api/t/public').set('Cookie', cookie(token))).body.data.loggedIn).toBe(true)
    })

    it('cookie sai dạng (rác, chữ hoa, thiếu ký tự) bị 401, không gây lỗi', async () => {
      const app = buildApp()
      for (const bad of ['rac', 'A'.repeat(64), 'a'.repeat(63), "'; DROP TABLE users; --", '']) {
        const res = await request(app).get('/api/t/me').set('Cookie', cookie(bad))
        expect(res.status).toBe(401)
      }
    })

    it('token đúng dạng nhưng không có trong database: 401', async () => {
      const res = await request(buildApp()).get('/api/t/me').set('Cookie', cookie(generateSessionToken().token))

      expect(res.status).toBe(401)
    })

    it('database chỉ lưu hash: dùng chính hash làm cookie thì KHÔNG đăng nhập được', async () => {
      const { tokenHash } = await login('dunghash')
      const res = await request(buildApp()).get('/api/t/me').set('Cookie', cookie(tokenHash))

      expect(res.status).toBe(401)
    })

    it('phiên đã hết hạn: 401 dù dòng còn trong bảng', async () => {
      const { token, tokenHash } = await login('hethan')
      await pool.query(
        `UPDATE sessions SET created_at = now() - interval '8 days', expires_at = now() - interval '1 day' WHERE token_hash = $1`,
        [tokenHash],
      )

      const res = await request(buildApp()).get('/api/t/me').set('Cookie', cookie(token))
      expect(res.status).toBe(401)
    })

    it('sau logout (xóa phiên) cookie cũ bị từ chối, phiên thiết bị khác vẫn dùng được', async () => {
      const laptop = await login('logout')
      const phone = generateSessionToken()
      await createSession(db, { userId: laptop.user.id, tokenHash: phone.tokenHash, csrfToken: generateCsrfToken() })
      const app = buildApp()

      expect((await request(app).get('/api/t/me').set('Cookie', cookie(laptop.token))).status).toBe(200)
      await deleteSession(db, laptop.tokenHash)

      expect((await request(app).get('/api/t/me').set('Cookie', cookie(laptop.token))).status).toBe(401)
      expect((await request(app).get('/api/t/me').set('Cookie', cookie(phone.token))).status).toBe(200)
    })

    it('cookie trùng tên (hai giá trị) bị coi là không hợp lệ, kể cả khi một giá trị đúng', async () => {
      const { token } = await login('trungten')
      const res = await request(buildApp())
        .get('/api/t/me')
        .set('Cookie', `${cookie(token)}; ${cookie(generateSessionToken().token)}`)

      expect(res.status).toBe(401)
    })

    it('cookie tên khác (ví dụ tên production) không được chấp nhận ở môi trường dev', async () => {
      const { token } = await login('tenkhac')
      const res = await request(buildApp()).get('/api/t/me').set('Cookie', `__Host-teamboard_session=${token}`)

      expect(res.status).toBe(401)
    })

    it('token chỉ được đọc từ cookie, không từ header Authorization, query hay body', async () => {
      const { token } = await login('kenhkhac')
      const app = buildApp()

      expect((await request(app).get('/api/t/me').set('Authorization', `Bearer ${token}`)).status).toBe(401)
      expect((await request(app).get(`/api/t/me?token=${token}`)).status).toBe(401)
      expect((await request(app).get('/api/t/me').set('X-Session-Token', token)).status).toBe(401)
    })

    it('lỗi database là 500 INTERNAL_ERROR, KHÔNG giả thành 401 làm người dùng bị đăng xuất oan', async () => {
      const { token } = await login('dbloi')
      const deadPool = createPool('postgres://teamboard_app:x@127.0.0.1:1/teamboard_integration_test')
      try {
        const res = await request(buildApp(createDb(deadPool))).get('/api/t/me').set('Cookie', cookie(token))

        expect(res.status).toBe(500)
        expect(res.body.error.code).toBe('INTERNAL_ERROR')
      } finally {
        await deadPool.end()
      }
    })
  })

  describe('CSRF cho thao tác ghi (requireCsrf)', () => {
    it('đủ Origin, marker, cookie phiên và CSRF đúng: 200', async () => {
      const { token, csrfToken } = await login('csrfok')
      const res = await request(buildApp())
        .post('/api/t/act')
        .set({ ...writeHeaders, Cookie: cookie(token), 'X-CSRF-Token': csrfToken })
        .send({})

      expect(res.status).toBe(200)
      expect(res.body).toEqual({ data: { acted: true } })
    })

    it('thiếu X-CSRF-Token: 403 CSRF_INVALID', async () => {
      const { token } = await login('thieucsrf')
      const res = await request(buildApp())
        .post('/api/t/act')
        .set({ ...writeHeaders, Cookie: cookie(token) })
        .send({})

      expect(res.status).toBe(403)
      expect(res.body.error.code).toBe('CSRF_INVALID')
    })

    it('CSRF token sai hoặc sai dạng: 403', async () => {
      const { token } = await login('saicsrf')
      const app = buildApp()
      for (const bad of [generateCsrfToken(), 'rac', 'A'.repeat(64), '']) {
        const res = await request(app)
          .post('/api/t/act')
          .set({ ...writeHeaders, Cookie: cookie(token), 'X-CSRF-Token': bad })
          .send({})
        expect(res.status).toBe(403)
        expect(res.body.error.code).toBe('CSRF_INVALID')
      }
    })

    it('CSRF token của phiên khác (cùng user hoặc user khác) bị từ chối', async () => {
      const a = await login('csrf-a')
      const b = await login('csrf-b')
      const res = await request(buildApp())
        .post('/api/t/act')
        .set({ ...writeHeaders, Cookie: cookie(a.token), 'X-CSRF-Token': b.csrfToken })
        .send({})

      expect(res.status).toBe(403)
      expect(res.body.error.code).toBe('CSRF_INVALID')
    })

    it('token đăng nhập trong cookie KHÔNG thay được CSRF token (hai giá trị độc lập)', async () => {
      const { token, csrfToken } = await login('doclap')
      expect(token).not.toBe(csrfToken)

      const res = await request(buildApp())
        .post('/api/t/act')
        .set({ ...writeHeaders, Cookie: cookie(token), 'X-CSRF-Token': token })
        .send({})

      expect(res.status).toBe(403)
    })

    it('chưa đăng nhập: 401 AUTH_REQUIRED (không lộ thông tin về CSRF)', async () => {
      const res = await request(buildApp())
        .post('/api/t/act')
        .set({ ...writeHeaders, 'X-CSRF-Token': generateCsrfToken() })
        .send({})

      expect(res.status).toBe(401)
      expect(res.body.error.code).toBe('AUTH_REQUIRED')
    })

    it('trang lạ có cookie của nạn nhân nhưng không đọc được CSRF token: bị chặn ở Origin', async () => {
      const { token, csrfToken } = await login('nannhan')
      const res = await request(buildApp())
        .post('/api/t/act')
        .set({ ...writeHeaders, Origin: 'https://evil.example.com', Cookie: cookie(token), 'X-CSRF-Token': csrfToken })
        .send({})

      expect(res.status).toBe(403)
      expect(res.body.error.code).toBe('ORIGIN_NOT_ALLOWED')
    })

    it('CSRF ổn định trong một phiên: dùng lại nhiều lần đều hợp lệ (nhiều tab không vô hiệu hóa nhau)', async () => {
      const { token, csrfToken } = await login('nhieutab')
      const app = buildApp()

      for (let i = 0; i < 3; i++) {
        const res = await request(app)
          .post('/api/t/act')
          .set({ ...writeHeaders, Cookie: cookie(token), 'X-CSRF-Token': csrfToken })
          .send({})
        expect(res.status).toBe(200)
      }
    })

    it('sau logout, cùng cookie và CSRF cũ không thực hiện được thao tác ghi', async () => {
      const { token, tokenHash, csrfToken } = await login('saulogout')
      const app = buildApp()
      await deleteSession(db, tokenHash)

      const res = await request(app)
        .post('/api/t/act')
        .set({ ...writeHeaders, Cookie: cookie(token), 'X-CSRF-Token': csrfToken })
        .send({})

      expect(res.status).toBe(401)
    })

    it('GET không đòi CSRF token', async () => {
      const { token } = await login('getkhongcsrf')
      const res = await request(buildApp()).get('/api/t/me').set('Cookie', cookie(token))

      expect(res.status).toBe(200)
    })
  })
})
