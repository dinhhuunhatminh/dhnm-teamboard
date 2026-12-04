import { existsSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { createPool } from '../../src/db/pool.js'

if (existsSync('.env')) {
  process.loadEnvFile('.env')
}

const testDatabaseUrl = process.env.TEST_DATABASE_URL

const SUFFIX = '@sessions-db-test.example'
const hex64 = (char: string) => char.repeat(64)

describe.skipIf(!testDatabaseUrl)('bảng sessions trên PostgreSQL thật', () => {
  const pool = createPool(testDatabaseUrl ?? 'postgres://invalid')

  async function createUser(label: string): Promise<string> {
    const id = randomUUID()
    await pool.query('INSERT INTO users (id, email, password_hash) VALUES ($1, $2, $3)', [
      id,
      `${label}${SUFFIX}`,
      'scrypt$demo$khong-phai-hash-that',
    ])
    return id
  }

  type SessionInput = {
    userId: string
    tokenHash?: string
    csrfToken?: string
    createdAt?: string
    expiresAt?: string
  }

  async function insertSession(input: SessionInput) {
    return pool.query(
      `INSERT INTO sessions (id, user_id, token_hash, csrf_token, created_at, expires_at)
       VALUES ($1, $2, $3, $4, COALESCE($5::timestamptz, now()), COALESCE($6::timestamptz, now() + interval '7 days'))`,
      [
        randomUUID(),
        input.userId,
        input.tokenHash ?? hex64('a'),
        input.csrfToken ?? hex64('b'),
        input.createdAt ?? null,
        input.expiresAt ?? null,
      ],
    )
  }

  async function sqlState(promise: Promise<unknown>): Promise<string | undefined> {
    try {
      await promise
      return undefined
    } catch (error) {
      return (error as { code?: string }).code
    }
  }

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

  describe('cấu trúc', () => {
    it('có đúng cột, ràng buộc và index theo thiết kế', async () => {
      const cols = await pool.query<{ column_name: string; data_type: string; is_nullable: string }>(
        `SELECT column_name, data_type, is_nullable FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'sessions' ORDER BY column_name`,
      )
      expect(cols.rows).toEqual([
        { column_name: 'created_at', data_type: 'timestamp with time zone', is_nullable: 'NO' },
        { column_name: 'csrf_token', data_type: 'text', is_nullable: 'NO' },
        { column_name: 'expires_at', data_type: 'timestamp with time zone', is_nullable: 'NO' },
        { column_name: 'id', data_type: 'uuid', is_nullable: 'NO' },
        { column_name: 'token_hash', data_type: 'text', is_nullable: 'NO' },
        { column_name: 'user_id', data_type: 'uuid', is_nullable: 'NO' },
      ])

      const constraints = await pool.query<{ conname: string }>(
        `SELECT conname FROM pg_constraint WHERE conrelid = 'public.sessions'::regclass ORDER BY conname`,
      )
      expect(constraints.rows.map(r => r.conname)).toEqual([
        'sessions_csrf_token_format',
        'sessions_expires_after_created',
        'sessions_pkey',
        'sessions_token_hash_format',
        'sessions_token_hash_unique',
        'sessions_user_id_users_id_fk',
      ])

      const indexes = await pool.query<{ indexname: string }>(
        `SELECT indexname FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'sessions' ORDER BY indexname`,
      )
      expect(indexes.rows.map(r => r.indexname)).toEqual([
        'sessions_expires_at_idx',
        'sessions_pkey',
        'sessions_token_hash_unique',
        'sessions_user_id_idx',
      ])
    })
  })

  describe('ràng buộc dữ liệu', () => {
    it('lưu được phiên hợp lệ và tự đặt created_at', async () => {
      const userId = await createUser('an')
      await insertSession({ userId })

      const { rows } = await pool.query(
        'SELECT created_at, expires_at FROM sessions WHERE user_id = $1',
        [userId],
      )
      expect(rows).toHaveLength(1)
      expect(rows[0].expires_at.getTime()).toBeGreaterThan(rows[0].created_at.getTime())
    })

    it('từ chối phiên của user không tồn tại (FK)', async () => {
      expect(await sqlState(insertSession({ userId: randomUUID() }))).toBe('23503')
    })

    it('từ chối token_hash trùng (UNIQUE)', async () => {
      const userId = await createUser('trung')
      await insertSession({ userId, tokenHash: hex64('c') })
      expect(await sqlState(insertSession({ userId, tokenHash: hex64('c') }))).toBe('23505')
    })

    it('từ chối token_hash sai định dạng: chữ hoa, thiếu/thừa ký tự, không phải hex', async () => {
      const userId = await createUser('hash')
      expect(await sqlState(insertSession({ userId, tokenHash: hex64('A') }))).toBe('23514')
      expect(await sqlState(insertSession({ userId, tokenHash: 'a'.repeat(63) }))).toBe('23514')
      expect(await sqlState(insertSession({ userId, tokenHash: 'a'.repeat(65) }))).toBe('23514')
      expect(await sqlState(insertSession({ userId, tokenHash: hex64('g') }))).toBe('23514')
      expect(await sqlState(insertSession({ userId, tokenHash: 'a'.repeat(63) + '\n' }))).toBe('23514')
    })

    it('từ chối csrf_token sai định dạng', async () => {
      const userId = await createUser('csrf')
      expect(await sqlState(insertSession({ userId, csrfToken: hex64('F') }))).toBe('23514')
      expect(await sqlState(insertSession({ userId, csrfToken: 'b'.repeat(10) }))).toBe('23514')
      expect(await sqlState(insertSession({ userId, csrfToken: '' }))).toBe('23514')
    })

    it('từ chối expires_at không lớn hơn created_at', async () => {
      const userId = await createUser('han')
      const at = '2026-12-01T00:00:00Z'
      expect(await sqlState(insertSession({ userId, createdAt: at, expiresAt: at }))).toBe('23514')
      expect(
        await sqlState(insertSession({ userId, createdAt: at, expiresAt: '2026-11-30T00:00:00Z' })),
      ).toBe('23514')
      expect(
        await sqlState(insertSession({ userId, createdAt: at, expiresAt: '2026-12-08T00:00:00Z' })),
      ).toBeUndefined()
    })

    it('không dùng CHECK với now(): phiên đã hết hạn vẫn lưu được, việc từ chối nằm ở truy vấn xác thực', async () => {
      const userId = await createUser('cu')
      const code = await sqlState(
        insertSession({ userId, createdAt: '2020-01-01T00:00:00Z', expiresAt: '2020-01-08T00:00:00Z' }),
      )
      expect(code).toBeUndefined()
    })
  })

  describe('nhiều thiết bị và dọn dữ liệu', () => {
    it('một user có nhiều phiên; xóa một phiên không ảnh hưởng phiên kia', async () => {
      const userId = await createUser('nhieu')
      await insertSession({ userId, tokenHash: hex64('1') })
      await insertSession({ userId, tokenHash: hex64('2') })

      await pool.query('DELETE FROM sessions WHERE token_hash = $1', [hex64('1')])

      const { rows } = await pool.query('SELECT token_hash FROM sessions WHERE user_id = $1', [userId])
      expect(rows.map(r => r.token_hash)).toEqual([hex64('2')])
    })

    it('xóa user thì các phiên của user đó bị xóa theo (CASCADE), phiên user khác còn nguyên', async () => {
      const a = await createUser('a-cascade')
      const b = await createUser('b-cascade')
      await insertSession({ userId: a, tokenHash: hex64('3') })
      await insertSession({ userId: a, tokenHash: hex64('4') })
      await insertSession({ userId: b, tokenHash: hex64('5') })

      await pool.query('DELETE FROM users WHERE id = $1', [a])

      const { rows } = await pool.query('SELECT user_id FROM sessions WHERE user_id = ANY($1)', [[a, b]])
      expect(rows.map(r => r.user_id)).toEqual([b])
    })
  })
})
