import request from 'supertest'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { createSession, createUser } from '../../src/modules/auth/auth.repository.js'
import { hashPassword } from '../../src/security/password.js'
import { generateCsrfToken, generateSessionToken } from '../../src/security/tokens.js'
import { createKit, ORIGIN, testDatabaseUrl, type Actor } from '../support/kit.js'

const SUFFIX = '@account-test.example'
const OLD = 'mat-khau-cu-123'
const NEW = 'mat-khau-moi-456'
const headers = { Origin: ORIGIN, 'X-TeamBoard-Client': 'web', 'Content-Type': 'application/json' }

describe.skipIf(!testDatabaseUrl)('tài khoản: đổi mật khẩu và đăng xuất mọi thiết bị', () => {
  const kit = createKit(SUFFIX)
  const { pool, db, app, get, send } = kit

  // Người dùng có mật khẩu thật (băm scrypt) để thử đăng nhập lại; mỗi lần gọi tạo thêm một phiên (một "thiết bị").
  async function userWithPassword(label: string) {
    const email = `${label}${SUFFIX}`
    const user = await createUser(db, { email, passwordHash: await hashPassword(OLD) })
    const device = async (): Promise<Actor> => {
      const { token, tokenHash } = generateSessionToken()
      const csrf = generateCsrfToken()
      await createSession(db, { userId: user.id, tokenHash, csrfToken: csrf })
      return { id: user.id, email, token, csrf }
    }
    return { id: user.id, email, device }
  }
  const login = (email: string, password: string) => request(app).post('/api/auth/login').set(headers).send({ email, password })
  const sessionStatus = async (who: Actor) => (await get(who, '/api/auth/session')).status
  const sessionCount = async (userId: string) =>
    (await pool.query('SELECT count(*)::int AS n FROM sessions WHERE user_id = $1', [userId])).rows[0].n as number
  const hashOf = async (userId: string) => (await pool.query('SELECT password_hash FROM users WHERE id = $1', [userId])).rows[0].password_hash as string
  const change = (who: Actor, body: unknown) => send('post', who, '/api/auth/change-password', body)

  beforeAll(async () => {
    const { rows } = await pool.query<{ db: string }>('SELECT current_database() AS db')
    expect(rows[0]!.db).toMatch(/^teamboard_.*_test$/)
  })
  afterEach(() => kit.cleanup())
  afterAll(() => pool.end())

  describe('đổi mật khẩu', () => {
    it('thành công: 204; mật khẩu cũ hết dùng được, mật khẩu mới đăng nhập được; hash mới khác hash cũ', async () => {
      const u = await userWithPassword('lan')
      const here = await u.device()
      const before = await hashOf(u.id)
      expect((await change(here, { currentPassword: OLD, newPassword: NEW })).status).toBe(204)
      expect(await hashOf(u.id)).not.toBe(before)
      expect((await login(u.email, OLD)).status).toBe(401)
      expect((await login(u.email, NEW)).status).toBe(200)
    })

    it('giữ phiên đang dùng, hủy mọi phiên khác của CHÍNH tài khoản, không đụng người khác', async () => {
      const u = await userWithPassword('lan')
      const here = await u.device()
      const phone = await u.device()
      const laptop = await u.device()
      const other = await (await userWithPassword('binh')).device()
      expect((await change(here, { currentPassword: OLD, newPassword: NEW })).status).toBe(204)
      expect(await sessionStatus(here)).toBe(200)
      expect(await sessionStatus(phone)).toBe(401)
      expect(await sessionStatus(laptop)).toBe(401)
      expect(await sessionStatus(other)).toBe(200)
      expect(await sessionCount(u.id)).toBe(1)
    })

    it('mật khẩu hiện tại sai: 400 CURRENT_PASSWORD_INVALID, hash và các phiên khác giữ nguyên', async () => {
      const u = await userWithPassword('lan')
      const here = await u.device()
      const phone = await u.device()
      const before = await hashOf(u.id)
      const res = await change(here, { currentPassword: 'sai-mat-khau-999', newPassword: NEW })
      expect(res.status).toBe(400)
      expect(res.body.error.code).toBe('CURRENT_PASSWORD_INVALID')
      expect(await hashOf(u.id)).toBe(before)
      expect(await sessionStatus(phone)).toBe(200)
      expect((await login(u.email, OLD)).status).toBe(200)
    })

    it.each([
      ['mật khẩu mới ngắn hơn 8 ký tự', { currentPassword: OLD, newPassword: 'ngan' }],
      ['mật khẩu mới dài hơn 128 ký tự', { currentPassword: OLD, newPassword: 'a'.repeat(129) }],
      ['mật khẩu mới trùng mật khẩu cũ', { currentPassword: OLD, newPassword: OLD }],
      ['thiếu mật khẩu hiện tại', { newPassword: NEW }],
      ['thiếu mật khẩu mới', { currentPassword: OLD }],
      ['field lạ', { currentPassword: OLD, newPassword: NEW, email: 'x@y.z' }],
      ['mật khẩu không phải chuỗi', { currentPassword: 123, newPassword: NEW }],
    ])('dữ liệu sai (%s): 400 VALIDATION_ERROR và không đổi gì', async (_name, body) => {
      const u = await userWithPassword('lan')
      const here = await u.device()
      const before = await hashOf(u.id)
      const res = await change(here, body)
      expect(res.status).toBe(400)
      expect(res.body.error.code).toBe('VALIDATION_ERROR')
      expect(await hashOf(u.id)).toBe(before)
    })

    it('mật khẩu mới có khoảng trắng đầu/cuối được giữ nguyên (không trim)', async () => {
      const u = await userWithPassword('lan')
      const here = await u.device()
      expect((await change(here, { currentPassword: OLD, newPassword: '  co-khoang-trang  ' })).status).toBe(204)
      expect((await login(u.email, '  co-khoang-trang  ')).status).toBe(200)
      expect((await login(u.email, 'co-khoang-trang')).status).toBe(401)
    })

    it('chưa đăng nhập: 401; thiếu CSRF: 403', async () => {
      const u = await userWithPassword('lan')
      const here = await u.device()
      expect((await request(app).post('/api/auth/change-password').set(headers).send({ currentPassword: OLD, newPassword: NEW })).status).toBe(401)
      const noCsrf = await request(app)
        .post('/api/auth/change-password')
        .set({ ...headers, Cookie: `teamboard_session_dev=${here.token}` })
        .send({ currentPassword: OLD, newPassword: NEW })
      expect(noCsrf.status).toBe(403)
      expect((await login(u.email, OLD)).status).toBe(200)
    })

    it('phản hồi không chứa mật khẩu hay hash', async () => {
      const u = await userWithPassword('lan')
      const here = await u.device()
      const res = await change(here, { currentPassword: 'sai-mat-khau-999', newPassword: NEW })
      expect(JSON.stringify(res.body)).not.toContain('sai-mat-khau-999')
      expect(JSON.stringify(res.body)).not.toContain(NEW)
      expect(JSON.stringify(res.body)).not.toContain('scrypt')
    })

    it('ĐUA: hai yêu cầu đổi cùng lúc với cùng mật khẩu hiện tại: đúng một thành công', async () => {
      for (let round = 0; round < 3; round += 1) {
        const u = await userWithPassword(`lan${round}`)
        const a = await u.device()
        const b = await u.device()
        const [r1, r2] = await Promise.all([
          change(a, { currentPassword: OLD, newPassword: 'mat-khau-A-123' }),
          change(b, { currentPassword: OLD, newPassword: 'mat-khau-B-456' }),
        ])
        expect([r1.status, r2.status].sort()).toEqual([204, 400])
        // Chỉ một trong hai mật khẩu mới đăng nhập được.
        const okA = (await login(u.email, 'mat-khau-A-123')).status === 200
        const okB = (await login(u.email, 'mat-khau-B-456')).status === 200
        expect(okA !== okB).toBe(true)
      }
    })
  })

  describe('đăng xuất mọi thiết bị', () => {
    it('204, xóa cookie, hủy tất cả phiên kể cả phiên hiện tại; người khác không bị ảnh hưởng', async () => {
      const u = await userWithPassword('lan')
      const here = await u.device()
      const phone = await u.device()
      const other = await (await userWithPassword('binh')).device()
      const res = await send('post', here, '/api/auth/logout-all')
      expect(res.status).toBe(204)
      expect(String(res.headers['set-cookie'])).toContain('teamboard_session_dev=;')
      expect(await sessionStatus(here)).toBe(401)
      expect(await sessionStatus(phone)).toBe(401)
      expect(await sessionStatus(other)).toBe(200)
      expect(await sessionCount(u.id)).toBe(0)
    })

    it('chưa đăng nhập: 401; thiếu CSRF: 403; body có field lạ: 400', async () => {
      const u = await userWithPassword('lan')
      const here = await u.device()
      expect((await request(app).post('/api/auth/logout-all').set(headers).send({})).status).toBe(401)
      const noCsrf = await request(app).post('/api/auth/logout-all').set({ ...headers, Cookie: `teamboard_session_dev=${here.token}` }).send({})
      expect(noCsrf.status).toBe(403)
      expect((await send('post', here, '/api/auth/logout-all', { x: 1 })).status).toBe(400)
      expect(await sessionStatus(here)).toBe(200)
    })

    it('sau khi đăng xuất mọi nơi vẫn đăng nhập lại được bằng mật khẩu', async () => {
      const u = await userWithPassword('lan')
      await send('post', await u.device(), '/api/auth/logout-all')
      expect((await login(u.email, OLD)).status).toBe(200)
    })
  })
})
