import { existsSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { drizzle } from 'drizzle-orm/node-postgres'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { runMigrations } from '../../src/db/migrate.js'
import { createPool } from '../../src/db/pool.js'
import { users } from '../../src/db/schema/index.js'

if (existsSync('.env')) {
  process.loadEnvFile('.env')
}

const testDatabaseUrl = process.env.TEST_DATABASE_URL

// Dữ liệu của file này luôn dùng đuôi email riêng để dọn đúng phần mình tạo.
const SUFFIX = '@users-db-test.example'
const hash = 'scrypt$demo$khong-phai-hash-that'

describe.skipIf(!testDatabaseUrl)('bảng users trên PostgreSQL thật', () => {
  const pool = createPool(testDatabaseUrl ?? 'postgres://invalid')
  const db = drizzle(pool)

  async function insertRaw(email: string | null, passwordHash: string | null = hash) {
    return pool.query('INSERT INTO users (id, email, password_hash) VALUES ($1, $2, $3)', [
      randomUUID(),
      email,
      passwordHash,
    ])
  }

  // Trả về mã lỗi PostgreSQL (ví dụ 23505 unique, 23514 check, 23502 not null).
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
    // Chốt chặn: không bao giờ ghi dữ liệu thử vào database không phải test.
    // Migration đã được tests/global-setup.ts áp dụng một lần trước khi các file test chạy song song.
    expect(rows[0]!.db).toMatch(/^teamboard_.*_test$/)
  })

  afterEach(async () => {
    await pool.query('DELETE FROM users WHERE email LIKE $1', [`%${SUFFIX}`])
  })

  afterAll(async () => {
    await pool.end()
  })

  describe('migration', () => {
    it('tạo bảng users đúng cột, kiểu và ràng buộc', async () => {
      const cols = await pool.query<{ column_name: string; data_type: string; is_nullable: string }>(
        `SELECT column_name, data_type, is_nullable FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'users' ORDER BY column_name`,
      )
      expect(cols.rows).toEqual([
        { column_name: 'created_at', data_type: 'timestamp with time zone', is_nullable: 'NO' },
        { column_name: 'email', data_type: 'text', is_nullable: 'NO' },
        { column_name: 'id', data_type: 'uuid', is_nullable: 'NO' },
        { column_name: 'password_hash', data_type: 'text', is_nullable: 'NO' },
      ])

      const constraints = await pool.query<{ conname: string }>(
        `SELECT conname FROM pg_constraint WHERE conrelid = 'public.users'::regclass ORDER BY conname`,
      )
      expect(constraints.rows.map(r => r.conname)).toEqual([
        'users_email_length',
        'users_email_normalized',
        'users_email_unique',
        'users_password_hash_not_empty',
        'users_pkey',
      ])
    })

    it('chạy lại migration khi đã đủ thì không áp dụng thêm lần nào', async () => {
      const count = async () =>
        Number((await pool.query('SELECT count(*) AS n FROM drizzle.__drizzle_migrations')).rows[0].n)

      const before = await count()
      await runMigrations(pool)
      await runMigrations(pool)

      expect(await count()).toBe(before)
      expect(before).toBeGreaterThanOrEqual(1)
    })
  })

  describe('ràng buộc dữ liệu', () => {
    it('lưu được user hợp lệ và tự đặt created_at', async () => {
      const id = randomUUID()
      await db.insert(users).values({ id, email: `an${SUFFIX}`, passwordHash: hash })

      const { rows } = await pool.query('SELECT email, created_at FROM users WHERE id = $1', [id])
      expect(rows[0].email).toBe(`an${SUFFIX}`)
      expect(rows[0].created_at).toBeInstanceOf(Date)
      expect(Math.abs(Date.now() - rows[0].created_at.getTime())).toBeLessThan(60_000)
    })

    it('từ chối email trùng (UNIQUE)', async () => {
      await insertRaw(`trung${SUFFIX}`)
      expect(await sqlState(insertRaw(`trung${SUFFIX}`))).toBe('23505')
    })

    it('hai request đăng ký cùng email cạnh tranh: đúng một thành công', async () => {
      const results = await Promise.allSettled([
        insertRaw(`race${SUFFIX}`),
        insertRaw(`race${SUFFIX}`),
        insertRaw(`race${SUFFIX}`),
      ])

      expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1)
      const rejected = results.filter(r => r.status === 'rejected') as PromiseRejectedResult[]
      expect(rejected.map(r => r.reason.code)).toEqual(['23505', '23505'])
      const { rows } = await pool.query('SELECT count(*) AS n FROM users WHERE email = $1', [`race${SUFFIX}`])
      expect(Number(rows[0].n)).toBe(1)
    })

    it('từ chối email chưa chuẩn hóa: có chữ hoa hoặc khoảng trắng đầu/cuối', async () => {
      expect(await sqlState(insertRaw(`Hoa${SUFFIX}`))).toBe('23514')
      expect(await sqlState(insertRaw(` khoang-trang${SUFFIX}`))).toBe('23514')
      expect(await sqlState(insertRaw(`khoang-trang${SUFFIX} `))).toBe('23514')
    })

    it('từ chối email rỗng hoặc dài quá 254 ký tự, chấp nhận đúng 254', async () => {
      expect(await sqlState(insertRaw(''))).toBe('23514')

      const at254 = 'a'.repeat(254 - SUFFIX.length) + SUFFIX
      expect(at254).toHaveLength(254)
      expect(await sqlState(insertRaw(at254))).toBeUndefined()

      const at255 = 'a'.repeat(255 - SUFFIX.length) + SUFFIX
      expect(await sqlState(insertRaw(at255))).toBe('23514')
    })

    it('từ chối thiếu email hoặc password_hash, và password_hash rỗng', async () => {
      expect(await sqlState(insertRaw(null))).toBe('23502')
      expect(await sqlState(insertRaw(`thieu-hash${SUFFIX}`, null))).toBe('23502')
      expect(await sqlState(insertRaw(`hash-rong${SUFFIX}`, ''))).toBe('23514')
    })

    it('từ chối id trùng (PRIMARY KEY)', async () => {
      const id = randomUUID()
      await pool.query('INSERT INTO users (id, email, password_hash) VALUES ($1, $2, $3)', [id, `a${SUFFIX}`, hash])
      const code = await sqlState(
        pool.query('INSERT INTO users (id, email, password_hash) VALUES ($1, $2, $3)', [id, `b${SUFFIX}`, hash]),
      )
      expect(code).toBe('23505')
    })
  })
})
