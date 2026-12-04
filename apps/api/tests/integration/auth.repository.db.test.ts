import { existsSync } from 'node:fs'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { createDb } from '../../src/db/client.js'
import { createPool } from '../../src/db/pool.js'
import { EmailTakenError } from '../../src/modules/auth/auth.errors.js'
import {
  SESSION_TTL_DAYS,
  createSession,
  createUser,
  deleteSession,
  findActiveSession,
  findUserByEmail,
} from '../../src/modules/auth/auth.repository.js'
import { generateCsrfToken, generateSessionToken } from '../../src/security/tokens.js'

if (existsSync('.env')) {
  process.loadEnvFile('.env')
}

const testDatabaseUrl = process.env.TEST_DATABASE_URL

const SUFFIX = '@auth-repo-test.example'
const hash = 'scrypt$demo$khong-phai-hash-that'

describe.skipIf(!testDatabaseUrl)('auth repository trên PostgreSQL thật', () => {
  const pool = createPool(testDatabaseUrl ?? 'postgres://invalid')
  const db = createDb(pool)

  beforeAll(async () => {
    const { rows } = await pool.query<{ db: string }>('SELECT current_database() AS db')
    expect(rows[0]!.db).toMatch(/^teamboard_.*_test$/)
  })

  // Xóa user của file này; CASCADE kéo theo sessions của họ.
  afterEach(async () => {
    await pool.query('DELETE FROM users WHERE email LIKE $1', [`%${SUFFIX}`])
  })

  afterAll(async () => {
    await pool.end()
  })

  async function newSession(userId: string) {
    const { token, tokenHash } = generateSessionToken()
    const csrfToken = generateCsrfToken()
    const session = await createSession(db, { userId, tokenHash, csrfToken })
    return { token, tokenHash, csrfToken, session }
  }

  describe('createUser / findUserByEmail', () => {
    it('tạo user, sinh id UUID và created_at, giữ nguyên password_hash', async () => {
      const user = await createUser(db, { email: `an${SUFFIX}`, passwordHash: hash })

      expect(user.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)
      expect(user.email).toBe(`an${SUFFIX}`)
      expect(user.passwordHash).toBe(hash)
      expect(user.createdAt).toBeInstanceOf(Date)
    })

    it('email trùng ném EmailTakenError', async () => {
      await createUser(db, { email: `trung${SUFFIX}`, passwordHash: hash })

      await expect(createUser(db, { email: `trung${SUFFIX}`, passwordHash: hash })).rejects.toBeInstanceOf(
        EmailTakenError,
      )
    })

    it('ba request đăng ký cùng email đồng thời: đúng một thành công, hai còn lại EmailTakenError', async () => {
      const results = await Promise.allSettled([
        createUser(db, { email: `race${SUFFIX}`, passwordHash: hash }),
        createUser(db, { email: `race${SUFFIX}`, passwordHash: hash }),
        createUser(db, { email: `race${SUFFIX}`, passwordHash: hash }),
      ])

      expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1)
      const rejected = results.filter(r => r.status === 'rejected') as PromiseRejectedResult[]
      expect(rejected).toHaveLength(2)
      for (const r of rejected) expect(r.reason).toBeInstanceOf(EmailTakenError)
    })

    it('lỗi khác (email chưa chuẩn hóa vi phạm CHECK) KHÔNG bị biến thành EmailTakenError', async () => {
      const error = await createUser(db, { email: `Hoa${SUFFIX}`, passwordHash: hash }).catch(e => e)

      expect(error).toBeInstanceOf(Error)
      expect(error).not.toBeInstanceOf(EmailTakenError)
    })

    it('tìm user theo email đã chuẩn hóa; không có thì trả null', async () => {
      const created = await createUser(db, { email: `tim${SUFFIX}`, passwordHash: hash })

      const found = await findUserByEmail(db, `tim${SUFFIX}`)
      expect(found?.id).toBe(created.id)
      expect(await findUserByEmail(db, `khong-co${SUFFIX}`)).toBeNull()
      // Chuẩn hóa là việc của tầng API; repository so khớp chính xác, không tự đổi hoa/thường.
      expect(await findUserByEmail(db, `TIM${SUFFIX}`)).toBeNull()
    })
  })

  describe('createSession', () => {
    it('lưu hash và csrf, KHÔNG lưu token gốc', async () => {
      const user = await createUser(db, { email: `luu${SUFFIX}`, passwordHash: hash })
      const { token, tokenHash, csrfToken, session } = await newSession(user.id)

      expect(session.tokenHash).toBe(tokenHash)
      expect(session.csrfToken).toBe(csrfToken)

      const dump = await pool.query('SELECT row_to_json(s)::text AS row FROM sessions s WHERE user_id = $1', [user.id])
      expect(dump.rows[0].row).not.toContain(token)
    })

    it(`hạn đúng ${SESSION_TTL_DAYS} ngày kể từ created_at, cả hai lấy từ đồng hồ database`, async () => {
      const user = await createUser(db, { email: `han${SUFFIX}`, passwordHash: hash })
      const { session } = await newSession(user.id)

      const diff = await pool.query<{ same: boolean }>(
        `SELECT (expires_at - created_at) = make_interval(days => $2) AS same FROM sessions WHERE id = $1`,
        [session.id, SESSION_TTL_DAYS],
      )
      expect(diff.rows[0]!.same).toBe(true)
      expect(Math.abs(session.createdAt.getTime() - Date.now())).toBeLessThan(60_000)
    })

    it('từ chối phiên cho user không tồn tại', async () => {
      const { tokenHash } = generateSessionToken()

      await expect(
        createSession(db, {
          userId: '11111111-1111-4111-8111-111111111111',
          tokenHash,
          csrfToken: generateCsrfToken(),
        }),
      ).rejects.toThrow()
    })
  })

  describe('findActiveSession', () => {
    it('trả phiên kèm user khi hash đúng và chưa hết hạn', async () => {
      const user = await createUser(db, { email: `cohieuluc${SUFFIX}`, passwordHash: hash })
      const { tokenHash, csrfToken } = await newSession(user.id)

      const found = await findActiveSession(db, tokenHash)

      expect(found?.user.id).toBe(user.id)
      expect(found?.user.email).toBe(`cohieuluc${SUFFIX}`)
      expect(found?.session.csrfToken).toBe(csrfToken)
    })

    it('hash lạ trả null', async () => {
      expect(await findActiveSession(db, generateSessionToken().tokenHash)).toBeNull()
    })

    it('phiên quá hạn bị từ chối dù dòng vẫn còn trong bảng (chưa có job dọn)', async () => {
      const user = await createUser(db, { email: `quahan${SUFFIX}`, passwordHash: hash })
      const { tokenHash } = generateSessionToken()
      await pool.query(
        `INSERT INTO sessions (id, user_id, token_hash, csrf_token, created_at, expires_at)
         VALUES (gen_random_uuid(), $1, $2, $3, now() - interval '8 days', now() - interval '1 day')`,
        [user.id, tokenHash, generateCsrfToken()],
      )

      const stillThere = await pool.query('SELECT 1 FROM sessions WHERE token_hash = $1', [tokenHash])
      expect(stillThere.rowCount).toBe(1)
      expect(await findActiveSession(db, tokenHash)).toBeNull()
    })

    it('phiên còn vài giây vẫn hợp lệ, vừa hết hạn thì bị từ chối', async () => {
      const user = await createUser(db, { email: `bien${SUFFIX}`, passwordHash: hash })
      const live = generateSessionToken()
      const dead = generateSessionToken()
      for (const [t, seconds] of [[live, 30], [dead, -1]] as const) {
        await pool.query(
          `INSERT INTO sessions (id, user_id, token_hash, csrf_token, created_at, expires_at)
           VALUES (gen_random_uuid(), $1, $2, $3, now() - interval '1 hour', now() + make_interval(secs => $4))`,
          [user.id, t.tokenHash, generateCsrfToken(), seconds],
        )
      }

      expect(await findActiveSession(db, live.tokenHash)).not.toBeNull()
      expect(await findActiveSession(db, dead.tokenHash)).toBeNull()
    })

    it('mỗi phiên chỉ trả về đúng user của nó khi có nhiều user', async () => {
      const a = await createUser(db, { email: `a-nhieu${SUFFIX}`, passwordHash: hash })
      const b = await createUser(db, { email: `b-nhieu${SUFFIX}`, passwordHash: hash })
      const sa = await newSession(a.id)
      const sb = await newSession(b.id)

      expect((await findActiveSession(db, sa.tokenHash))?.user.id).toBe(a.id)
      expect((await findActiveSession(db, sb.tokenHash))?.user.id).toBe(b.id)
    })
  })

  describe('deleteSession (logout)', () => {
    it('chỉ xóa đúng phiên của thiết bị hiện tại, phiên khác của cùng user còn nguyên', async () => {
      const user = await createUser(db, { email: `logout${SUFFIX}`, passwordHash: hash })
      const laptop = await newSession(user.id)
      const phone = await newSession(user.id)

      expect(await deleteSession(db, laptop.tokenHash)).toBe(true)

      expect(await findActiveSession(db, laptop.tokenHash)).toBeNull()
      expect(await findActiveSession(db, phone.tokenHash)).not.toBeNull()
    })

    it('xóa lần hai hoặc hash lạ trả false và không báo lỗi', async () => {
      const user = await createUser(db, { email: `hai-lan${SUFFIX}`, passwordHash: hash })
      const { tokenHash } = await newSession(user.id)

      expect(await deleteSession(db, tokenHash)).toBe(true)
      expect(await deleteSession(db, tokenHash)).toBe(false)
      expect(await deleteSession(db, generateSessionToken().tokenHash)).toBe(false)
    })
  })

  describe('tham gia transaction do service điều phối', () => {
    it('lỗi giữa chừng thì rollback cả user lẫn session (repository dùng đúng tx được truyền vào)', async () => {
      const { tokenHash } = generateSessionToken()

      await expect(
        db.transaction(async tx => {
          const user = await createUser(tx, { email: `rollback${SUFFIX}`, passwordHash: hash })
          await createSession(tx, { userId: user.id, tokenHash, csrfToken: generateCsrfToken() })
          throw new Error('lỗi cố ý sau khi đã ghi')
        }),
      ).rejects.toThrow('lỗi cố ý')

      expect(await findUserByEmail(db, `rollback${SUFFIX}`)).toBeNull()
      expect(await findActiveSession(db, tokenHash)).toBeNull()
    })

    it('thành công thì commit cả hai', async () => {
      const { tokenHash } = generateSessionToken()

      await db.transaction(async tx => {
        const user = await createUser(tx, { email: `commit${SUFFIX}`, passwordHash: hash })
        await createSession(tx, { userId: user.id, tokenHash, csrfToken: generateCsrfToken() })
      })

      expect((await findActiveSession(db, tokenHash))?.user.email).toBe(`commit${SUFFIX}`)
    })
  })
})
