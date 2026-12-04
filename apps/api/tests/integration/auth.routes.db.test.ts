import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import request from 'supertest'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { createApp } from '../../src/app.js'
import { createDb } from '../../src/db/client.js'
import { createPool } from '../../src/db/pool.js'
import { createUser, SESSION_TTL_DAYS } from '../../src/modules/auth/auth.repository.js'
import { hashPassword } from '../../src/security/password.js'

if (existsSync('.env')) {
  process.loadEnvFile('.env')
}

const testDatabaseUrl = process.env.TEST_DATABASE_URL

const SUFFIX = '@auth-routes-test.example'
const ORIGIN = 'https://app.example.com'
const COOKIE = 'teamboard_session_dev'
const PASSWORD = 'matkhau12345'
const writeHeaders = { Origin: ORIGIN, 'X-TeamBoard-Client': 'web', 'Content-Type': 'application/json' }

describe.skipIf(!testDatabaseUrl)('endpoint auth trên PostgreSQL thật', () => {
  const pool = createPool(testDatabaseUrl ?? 'postgres://invalid')
  const db = createDb(pool)
  const sessionCookie = { name: COOKIE, secure: false }
  // Giới hạn tần suất được đặt rất cao để file này kiểm hành vi endpoint; việc giới hạn có test riêng
  // (ratelimit.db.test.ts). Với giá trị mặc định, hàng chục request từ cùng một IP sẽ bị chặn đúng thiết kế.
  const noLimit = { generalPerMinute: 100_000, authPerMinute: 100_000 }
  const app = createApp({ pool, auth: { db, sessionCookie }, trustedFrontendOrigins: [ORIGIN], rateLimit: noLimit })

  let passwordHash = ''

  // Tạo user thẳng bằng repository với hash tính một lần, để test không tốn ~250 ms băm cho mỗi user.
  async function seedUser(label: string) {
    return createUser(db, { email: `${label}${SUFFIX}`, passwordHash })
  }

  const post = (path: string, body: unknown, extra: Record<string, string> = {}) =>
    request(app).post(path).set({ ...writeHeaders, ...extra }).send(body as object)

  async function login(label: string, appUnderTest = app) {
    const res = await request(appUnderTest)
      .post('/api/auth/login')
      .set(writeHeaders)
      .send({ email: `${label}${SUFFIX}`, password: PASSWORD })
    expect(res.status).toBe(200)
    const setCookie = (res.headers['set-cookie'] as unknown as string[])[0]!
    const token = setCookie.split(';')[0]!.split('=')[1]!
    return { res, token, csrfToken: res.body.data.csrfToken as string, setCookie }
  }

  beforeAll(async () => {
    const { rows } = await pool.query<{ db: string }>('SELECT current_database() AS db')
    expect(rows[0]!.db).toMatch(/^teamboard_.*_test$/)
    passwordHash = await hashPassword(PASSWORD)
  })

  afterEach(async () => {
    await pool.query('DELETE FROM users WHERE email LIKE $1', [`%${SUFFIX}`])
  })

  afterAll(async () => {
    await pool.end()
  })

  describe('POST /api/auth/register', () => {
    it('201: trả UserPublic, không đặt cookie, không tự tạo phiên', async () => {
      const res = await post('/api/auth/register', { email: `an${SUFFIX}`, password: PASSWORD })

      expect(res.status).toBe(201)
      expect(Object.keys(res.body.data).sort()).toEqual(['createdAt', 'email', 'id'])
      expect(res.body.data.email).toBe(`an${SUFFIX}`)
      expect(res.body.data.id).toMatch(/^[0-9a-f-]{36}$/)
      expect(new Date(res.body.data.createdAt).toString()).not.toBe('Invalid Date')
      expect(res.headers['set-cookie']).toBeUndefined()

      const sessions = await pool.query('SELECT 1 FROM sessions WHERE user_id = $1', [res.body.data.id])
      expect(sessions.rowCount).toBe(0)
    })

    it('chuẩn hóa email (bỏ khoảng trắng, chữ thường), băm mật khẩu và không lưu/trả mật khẩu gốc', async () => {
      const res = await post('/api/auth/register', { email: `  Binh${SUFFIX.toUpperCase()}  `, password: PASSWORD })

      expect(res.status).toBe(201)
      expect(res.body.data.email).toBe(`binh${SUFFIX}`)
      const row = await pool.query('SELECT email, password_hash FROM users WHERE id = $1', [res.body.data.id])
      expect(row.rows[0].email).toBe(`binh${SUFFIX}`)
      expect(row.rows[0].password_hash).toMatch(/^scrypt\$131072\$8\$1\$/)
      expect(row.rows[0].password_hash).not.toContain(PASSWORD)
      expect(JSON.stringify(res.body)).not.toContain('scrypt$')
      expect(JSON.stringify(res.body)).not.toContain(PASSWORD)
    })

    it('mật khẩu 8 khoảng trắng hợp lệ (không trim), mật khẩu tính theo code point', async () => {
      expect((await post('/api/auth/register', { email: `khoangtrang${SUFFIX}`, password: '        ' })).status).toBe(201)
      // 4 emoji = 4 code point (8 đơn vị UTF-16): chưa đủ 8 ký tự.
      const short = await post('/api/auth/register', { email: `emoji${SUFFIX}`, password: '😀😀😀😀' })
      expect(short.status).toBe(400)
      expect((await post('/api/auth/register', { email: `emoji8${SUFFIX}`, password: '😀'.repeat(8) })).status).toBe(201)
    })

    it('409 EMAIL_TAKEN khi trùng, kể cả khác chữ hoa/khoảng trắng', async () => {
      await seedUser('trung')

      const res = await post('/api/auth/register', { email: `  TRUNG${SUFFIX.toUpperCase()} `, password: PASSWORD })

      expect(res.status).toBe(409)
      expect(res.body.error.code).toBe('EMAIL_TAKEN')
    })

    it('ba request đăng ký cùng email đồng thời: đúng một 201, hai còn lại 409', async () => {
      const results = await Promise.all(
        [1, 2, 3].map(() => post('/api/auth/register', { email: `race${SUFFIX}`, password: PASSWORD })),
      )

      expect(results.map(r => r.status).sort()).toEqual([201, 409, 409])
      const count = await pool.query('SELECT count(*) AS n FROM users WHERE email = $1', [`race${SUFFIX}`])
      expect(Number(count.rows[0].n)).toBe(1)
    })

    const invalidBodies: Record<string, [unknown, string]> = {
      'thiếu email': [{ password: PASSWORD }, 'email'],
      'thiếu mật khẩu': [{ email: `a${SUFFIX}` }, 'password'],
      'email sai định dạng': [{ email: 'khong-phai-email', password: PASSWORD }, 'email'],
      'email rỗng': [{ email: '   ', password: PASSWORD }, 'email'],
      'email dài quá 254': [{ email: 'a'.repeat(250) + '@x.com', password: PASSWORD }, 'email'],
      'email không phải chuỗi': [{ email: 123, password: PASSWORD }, 'email'],
      'mật khẩu 7 ký tự': [{ email: `a${SUFFIX}`, password: '1234567' }, 'password'],
      'mật khẩu 129 ký tự': [{ email: `a${SUFFIX}`, password: 'a'.repeat(129) }, 'password'],
      'mật khẩu không phải chuỗi': [{ email: `a${SUFFIX}`, password: 12345678 }, 'password'],
      'field lạ role (không tự gán quyền)': [{ email: `a${SUFFIX}`, password: PASSWORD, role: 'owner' }, 'role'],
      'field lạ id': [{ email: `a${SUFFIX}`, password: PASSWORD, id: '11111111-1111-4111-8111-111111111111' }, 'id'],
    }
    for (const [name, [body, path]] of Object.entries(invalidBodies)) {
      it(`400 VALIDATION_ERROR: ${name}`, async () => {
        const res = await post('/api/auth/register', body)

        expect(res.status).toBe(400)
        expect(res.body.error.code).toBe('VALIDATION_ERROR')
        expect(res.body.error.fields.map((f: { path: string }) => f.path)).toContain(path)
        const users = await pool.query('SELECT 1 FROM users WHERE email LIKE $1', [`%${SUFFIX}`])
        expect(users.rowCount).toBe(0)
      })
    }

    it('lỗi validation không echo lại mật khẩu hay email đã nhập', async () => {
      const res = await post('/api/auth/register', { email: 'SECRET_EMAIL', password: 'SECRETPW' + 'x'.repeat(200) })

      expect(res.status).toBe(400)
      const text = JSON.stringify(res.body)
      expect(text).not.toContain('SECRET_EMAIL')
      expect(text).not.toContain('SECRETPW')
    })

    it('body là mảng bị 400, thiếu Origin bị 403, form urlencoded bị 415 (không tạo user)', async () => {
      expect((await post('/api/auth/register', [1, 2])).status).toBe(400)
      expect(
        (await request(app).post('/api/auth/register').set({ 'X-TeamBoard-Client': 'web', 'Content-Type': 'application/json' }).send({ email: `a${SUFFIX}`, password: PASSWORD })).status,
      ).toBe(403)
      expect(
        (await request(app).post('/api/auth/register').set({ Origin: ORIGIN, 'X-TeamBoard-Client': 'web', 'Content-Type': 'application/x-www-form-urlencoded' }).send(`email=a${SUFFIX}&password=${PASSWORD}`)).status,
      ).toBe(415)
      const users = await pool.query('SELECT 1 FROM users WHERE email LIKE $1', [`%${SUFFIX}`])
      expect(users.rowCount).toBe(0)
    })
  })

  describe('POST /api/auth/login', () => {
    it('200: trả user, csrfToken, expiresAt và đặt cookie đúng thuộc tính', async () => {
      const user = await seedUser('an')
      const { res, setCookie } = await login('an')

      expect(Object.keys(res.body.data).sort()).toEqual(['csrfToken', 'expiresAt', 'user'])
      expect(res.body.data.user).toEqual({
        id: user.id,
        email: `an${SUFFIX}`,
        createdAt: user.createdAt.toISOString(),
      })
      expect(res.body.data.csrfToken).toMatch(/^[0-9a-f]{64}$/)
      expect(res.headers['cache-control']).toBe('no-store')

      expect(setCookie.startsWith(`${COOKIE}=`)).toBe(true)
      expect(setCookie).toContain('HttpOnly')
      expect(setCookie).toContain('SameSite=Lax')
      expect(setCookie).toContain('Path=/')
      expect(setCookie).toContain(`Max-Age=${SESSION_TTL_DAYS * 24 * 60 * 60}`)
      expect(setCookie).not.toContain('Domain')
      expect(setCookie).not.toContain('Secure') // dev chạy HTTP localhost
    })

    it('database chỉ lưu SHA-256 của token cookie, csrfToken độc lập với token cookie, hạn đúng 7 ngày', async () => {
      const user = await seedUser('luu')
      const { token, csrfToken, res } = await login('luu')

      expect(token).toMatch(/^[0-9a-f]{64}$/)
      expect(csrfToken).not.toBe(token)

      const rows = await pool.query('SELECT token_hash, csrf_token, expires_at FROM sessions WHERE user_id = $1', [user.id])
      expect(rows.rowCount).toBe(1)
      expect(rows.rows[0].token_hash).toBe(createHash('sha256').update(token).digest('hex'))
      expect(rows.rows[0].token_hash).not.toBe(token)
      expect(rows.rows[0].csrf_token).toBe(csrfToken)
      expect(rows.rows[0].expires_at.toISOString()).toBe(res.body.data.expiresAt)

      const dump = await pool.query('SELECT row_to_json(s)::text AS row FROM sessions s WHERE user_id = $1', [user.id])
      expect(dump.rows[0].row).not.toContain(token)
    })

    it('chuẩn hóa email khi đăng nhập (chữ hoa, khoảng trắng)', async () => {
      await seedUser('hoa')
      const res = await post('/api/auth/login', { email: `  HOA${SUFFIX.toUpperCase()}  `, password: PASSWORD })

      expect(res.status).toBe(200)
    })

    it('sai mật khẩu và sai email trả cùng một lỗi, không tạo phiên, không đặt cookie', async () => {
      const user = await seedUser('sai')

      const wrongPassword = await post('/api/auth/login', { email: `sai${SUFFIX}`, password: 'sai-mat-khau-1' })
      const unknownEmail = await post('/api/auth/login', { email: `khong-co${SUFFIX}`, password: PASSWORD })

      for (const res of [wrongPassword, unknownEmail]) {
        expect(res.status).toBe(401)
        expect(res.body.error.code).toBe('INVALID_CREDENTIALS')
        expect(res.headers['set-cookie']).toBeUndefined()
      }
      // Hai phản hồi giống hệt nhau (trừ requestId) nên không dò được email nào tồn tại.
      expect(wrongPassword.body.error.message).toBe(unknownEmail.body.error.message)
      expect(Object.keys(wrongPassword.body.error)).toEqual(Object.keys(unknownEmail.body.error))

      const sessions = await pool.query('SELECT 1 FROM sessions WHERE user_id = $1', [user.id])
      expect(sessions.rowCount).toBe(0)
    })

    it('đường email không tồn tại vẫn tốn thời gian băm, ngang đường sai mật khẩu', async () => {
      await seedUser('thoigian')
      await post('/api/auth/login', { email: `none${SUFFIX}`, password: PASSWORD }) // khởi tạo hash giả

      const time = async (email: string) => {
        const started = performance.now()
        await post('/api/auth/login', { email, password: 'sai-mat-khau-1' })
        return performance.now() - started
      }
      const known = await time(`thoigian${SUFFIX}`)
      const unknown = await time(`none${SUFFIX}`)

      expect(known).toBeGreaterThan(50)
      expect(unknown).toBeGreaterThan(known * 0.5)
    })

    const invalidBodies: Record<string, unknown> = {
      'thiếu mật khẩu': { email: `a${SUFFIX}` },
      'mật khẩu rỗng': { email: `a${SUFFIX}`, password: '' },
      'mật khẩu 129 ký tự': { email: `a${SUFFIX}`, password: 'a'.repeat(129) },
      'email sai định dạng': { email: 'abc', password: PASSWORD },
      'field lạ': { email: `a${SUFFIX}`, password: PASSWORD, remember: true },
    }
    for (const [name, body] of Object.entries(invalidBodies)) {
      it(`400 VALIDATION_ERROR: ${name}`, async () => {
        const res = await post('/api/auth/login', body)

        expect(res.status).toBe(400)
        expect(res.body.error.code).toBe('VALIDATION_ERROR')
      })
    }

    it('mật khẩu 1 ký tự hợp lệ về định dạng (không áp luật 8 ký tự của đăng ký) nhưng sai thì 401', async () => {
      await seedUser('mot')
      const res = await post('/api/auth/login', { email: `mot${SUFFIX}`, password: 'x' })

      expect(res.status).toBe(401)
    })

    it('409 ALREADY_AUTHENTICATED khi trình duyệt đã có phiên hợp lệ, không tạo phiên mới', async () => {
      const user = await seedUser('da-dang-nhap')
      const { token } = await login('da-dang-nhap')

      const res = await post('/api/auth/login', { email: `da-dang-nhap${SUFFIX}`, password: PASSWORD }, { Cookie: `${COOKIE}=${token}` })

      expect(res.status).toBe(409)
      expect(res.body.error.code).toBe('ALREADY_AUTHENTICATED')
      const sessions = await pool.query('SELECT 1 FROM sessions WHERE user_id = $1', [user.id])
      expect(sessions.rowCount).toBe(1)
    })

    it('cookie phiên đã hết hạn hoặc rác thì vẫn đăng nhập được', async () => {
      const user = await seedUser('cu')
      const old = await login('cu')
      await pool.query(`UPDATE sessions SET created_at = now() - interval '8 days', expires_at = now() - interval '1 day' WHERE user_id = $1`, [user.id])

      const withExpired = await post('/api/auth/login', { email: `cu${SUFFIX}`, password: PASSWORD }, { Cookie: `${COOKIE}=${old.token}` })
      const withGarbage = await post('/api/auth/login', { email: `cu${SUFFIX}`, password: PASSWORD }, { Cookie: `${COOKIE}=rac` })

      expect(withExpired.status).toBe(200)
      expect(withGarbage.status).toBe(200)
    })

    it('hai trình duyệt đăng nhập cùng tài khoản nhận hai phiên và hai token khác nhau', async () => {
      const user = await seedUser('hai-may')
      const laptop = await login('hai-may')
      const phone = await login('hai-may')

      expect(laptop.token).not.toBe(phone.token)
      expect(laptop.csrfToken).not.toBe(phone.csrfToken)
      const sessions = await pool.query('SELECT 1 FROM sessions WHERE user_id = $1', [user.id])
      expect(sessions.rowCount).toBe(2)
    })

    it('Origin lạ bị 403 và không tạo phiên', async () => {
      const user = await seedUser('evil')
      const res = await post('/api/auth/login', { email: `evil${SUFFIX}`, password: PASSWORD }, { Origin: 'https://evil.example.com' })

      expect(res.status).toBe(403)
      const sessions = await pool.query('SELECT 1 FROM sessions WHERE user_id = $1', [user.id])
      expect(sessions.rowCount).toBe(0)
    })

    it('cookie production: có Secure, tên __Host-, Path=/, không Domain', async () => {
      await seedUser('prod')
      const prodApp = createApp({
        pool,
        auth: { db, sessionCookie: { name: '__Host-teamboard_session', secure: true } },
        trustedFrontendOrigins: [ORIGIN],
        rateLimit: noLimit,
      })

      const { setCookie } = await login('prod', prodApp)

      expect(setCookie.startsWith('__Host-teamboard_session=')).toBe(true)
      expect(setCookie).toContain('Secure')
      expect(setCookie).toContain('HttpOnly')
      expect(setCookie).toContain('Path=/')
      expect(setCookie).not.toContain('Domain')
    })
  })

  describe('GET /api/auth/session', () => {
    it('200: trả lại đúng user và csrfToken; reload nhiều lần không xoay CSRF, không gia hạn phiên', async () => {
      const user = await seedUser('reload')
      const { token, csrfToken } = await login('reload')
      const before = await pool.query('SELECT expires_at FROM sessions WHERE user_id = $1', [user.id])

      const first = await request(app).get('/api/auth/session').set('Cookie', `${COOKIE}=${token}`)
      const second = await request(app).get('/api/auth/session').set('Cookie', `${COOKIE}=${token}`)

      for (const res of [first, second]) {
        expect(res.status).toBe(200)
        expect(res.body.data.user.id).toBe(user.id)
        expect(res.body.data.csrfToken).toBe(csrfToken)
        expect(res.headers['cache-control']).toBe('no-store')
        expect(res.headers['set-cookie']).toBeUndefined()
      }
      const after = await pool.query('SELECT expires_at FROM sessions WHERE user_id = $1', [user.id])
      expect(after.rows[0].expires_at.getTime()).toBe(before.rows[0].expires_at.getTime())
    })

    it('401 AUTH_REQUIRED khi không có cookie, cookie rác hoặc phiên không tồn tại', async () => {
      for (const cookie of [undefined, `${COOKIE}=rac`, `${COOKIE}=${'a'.repeat(64)}`]) {
        const req = request(app).get('/api/auth/session')
        const res = await (cookie ? req.set('Cookie', cookie) : req)
        expect(res.status).toBe(401)
        expect(res.body.error.code).toBe('AUTH_REQUIRED')
      }
    })

    it('400 khi có tham số truy vấn lạ', async () => {
      await seedUser('query')
      const { token } = await login('query')
      const res = await request(app).get('/api/auth/session?x=1').set('Cookie', `${COOKIE}=${token}`)

      expect(res.status).toBe(400)
      expect(res.body.error.code).toBe('VALIDATION_ERROR')
    })

    it('Origin lạ bị 403 dù cookie hợp lệ (frontend lạ không đọc được CSRF token)', async () => {
      await seedUser('goclao')
      const { token } = await login('goclao')
      const res = await request(app).get('/api/auth/session').set({ Cookie: `${COOKIE}=${token}`, Origin: 'https://evil.example.com' })

      expect(res.status).toBe(403)
      expect(JSON.stringify(res.body)).not.toMatch(/csrfToken/)
    })
  })

  describe('POST /api/auth/logout', () => {
    it('204: xóa phiên, xóa cookie, cookie cũ không dùng được nữa', async () => {
      const user = await seedUser('out')
      const { token, csrfToken } = await login('out')

      const res = await post('/api/auth/logout', {}, { Cookie: `${COOKIE}=${token}`, 'X-CSRF-Token': csrfToken })

      expect(res.status).toBe(204)
      expect(res.text).toBe('')
      const cleared = (res.headers['set-cookie'] as unknown as string[])[0]!
      expect(cleared.startsWith(`${COOKIE}=;`)).toBe(true)
      expect(cleared).toContain('Path=/')
      expect(cleared).toMatch(/Expires=Thu, 01 Jan 1970/)
      expect(cleared).not.toContain('Domain')

      const sessions = await pool.query('SELECT 1 FROM sessions WHERE user_id = $1', [user.id])
      expect(sessions.rowCount).toBe(0)
      expect((await request(app).get('/api/auth/session').set('Cookie', `${COOKIE}=${token}`)).status).toBe(401)
    })

    it('chỉ xóa phiên của thiết bị hiện tại, phiên máy khác vẫn dùng được', async () => {
      await seedUser('hai-thiet-bi')
      const laptop = await login('hai-thiet-bi')
      const phone = await login('hai-thiet-bi')

      await post('/api/auth/logout', {}, { Cookie: `${COOKIE}=${laptop.token}`, 'X-CSRF-Token': laptop.csrfToken })

      expect((await request(app).get('/api/auth/session').set('Cookie', `${COOKIE}=${laptop.token}`)).status).toBe(401)
      expect((await request(app).get('/api/auth/session').set('Cookie', `${COOKIE}=${phone.token}`)).status).toBe(200)
    })

    it('403 CSRF_INVALID khi thiếu hoặc sai CSRF token, và phiên vẫn còn nguyên', async () => {
      const user = await seedUser('csrf')
      const { token } = await login('csrf')

      const missing = await post('/api/auth/logout', {}, { Cookie: `${COOKIE}=${token}` })
      const wrong = await post('/api/auth/logout', {}, { Cookie: `${COOKIE}=${token}`, 'X-CSRF-Token': 'a'.repeat(64) })

      expect(missing.status).toBe(403)
      expect(wrong.status).toBe(403)
      expect(missing.body.error.code).toBe('CSRF_INVALID')
      const sessions = await pool.query('SELECT 1 FROM sessions WHERE user_id = $1', [user.id])
      expect(sessions.rowCount).toBe(1)
    })

    it('401 AUTH_REQUIRED khi chưa đăng nhập hoặc đã logout rồi', async () => {
      expect((await post('/api/auth/logout', {})).status).toBe(401)

      await seedUser('hai-lan')
      const { token, csrfToken } = await login('hai-lan')
      const headers = { Cookie: `${COOKIE}=${token}`, 'X-CSRF-Token': csrfToken }
      expect((await post('/api/auth/logout', {}, headers)).status).toBe(204)
      expect((await post('/api/auth/logout', {}, headers)).status).toBe(401)
    })

    it('thiếu Origin bị 403 và body có dữ liệu thừa bị 400, phiên không bị xóa', async () => {
      const user = await seedUser('bao-ve')
      const { token, csrfToken } = await login('bao-ve')
      const auth = { Cookie: `${COOKIE}=${token}`, 'X-CSRF-Token': csrfToken }

      const noOrigin = await request(app)
        .post('/api/auth/logout')
        .set({ 'X-TeamBoard-Client': 'web', 'Content-Type': 'application/json', ...auth })
        .send({})
      const extra = await post('/api/auth/logout', { xoa: 'tat-ca' }, auth)

      expect(noOrigin.status).toBe(403)
      expect(extra.status).toBe(400)
      const sessions = await pool.query('SELECT 1 FROM sessions WHERE user_id = $1', [user.id])
      expect(sessions.rowCount).toBe(1)
    })
  })

  describe('toàn bộ vòng đời', () => {
    it('đăng ký → đăng nhập → reload → logout → phiên cũ bị từ chối → đăng nhập lại được', async () => {
      const email = `vongdoi${SUFFIX}`

      expect((await post('/api/auth/register', { email, password: PASSWORD })).status).toBe(201)
      const loggedIn = await post('/api/auth/login', { email, password: PASSWORD })
      expect(loggedIn.status).toBe(200)
      const token = (loggedIn.headers['set-cookie'] as unknown as string[])[0]!.split(';')[0]!.split('=')[1]!
      const csrf = loggedIn.body.data.csrfToken

      const reload = await request(app).get('/api/auth/session').set('Cookie', `${COOKIE}=${token}`)
      expect(reload.body.data.user.email).toBe(email)
      expect(reload.body.data.csrfToken).toBe(csrf)

      expect((await post('/api/auth/logout', {}, { Cookie: `${COOKIE}=${token}`, 'X-CSRF-Token': csrf })).status).toBe(204)
      expect((await request(app).get('/api/auth/session').set('Cookie', `${COOKIE}=${token}`)).status).toBe(401)

      expect((await post('/api/auth/login', { email, password: PASSWORD })).status).toBe(200)
    })
  })
})
