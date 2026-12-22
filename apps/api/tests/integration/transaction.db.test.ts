import { existsSync } from 'node:fs'
import { sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDb } from '../../src/db/client.js'
import { createPool } from '../../src/db/pool.js'
import { withTransaction } from '../../src/db/transaction.js'
import { ApiError } from '../../src/lib/api-error.js'

if (existsSync('.env')) {
  process.loadEnvFile('.env')
}

const testDatabaseUrl = process.env.TEST_DATABASE_URL

describe.skipIf(!testDatabaseUrl)('withTransaction trên PostgreSQL thật', () => {
  const pool = createPool(testDatabaseUrl ?? 'postgres://invalid')
  const db = createDb(pool)
  const LOCK_ID = '00000000-0000-4000-8000-0000000000f1'

  beforeAll(async () => {
    const { rows } = await pool.query<{ db: string }>('SELECT current_database() AS db')
    expect(rows[0]!.db).toMatch(/^teamboard_.*_test$/)
    await pool.query('INSERT INTO workspaces(id, name) VALUES ($1, $2) ON CONFLICT DO NOTHING', [LOCK_ID, 'Nhóm khóa'])
  })

  afterAll(async () => {
    await pool.query('DELETE FROM workspaces WHERE id = $1', [LOCK_ID])
    await pool.end()
  })

  it('trả kết quả của callback và commit', async () => {
    const result = await withTransaction(db, async tx => {
      const { rows } = await tx.execute(sql`SELECT 42 AS answer`)
      return rows[0]!.answer
    })
    expect(result).toBe(42)
  })

  it('callback ném lỗi thì rollback toàn bộ', async () => {
    await expect(
      withTransaction(db, async tx => {
        await tx.execute(sql`UPDATE workspaces SET name = 'Bị đổi' WHERE id = ${LOCK_ID}`)
        throw new Error('hỏng giữa chừng')
      }),
    ).rejects.toThrow('hỏng giữa chừng')

    const { rows } = await pool.query('SELECT name FROM workspaces WHERE id = $1', [LOCK_ID])
    expect(rows[0].name).toBe('Nhóm khóa')
  })

  it('chờ khóa quá lock_timeout thì trả 503 TEMPORARILY_UNAVAILABLE thay vì treo', async () => {
    const holder = await pool.connect()
    try {
      await holder.query('BEGIN')
      await holder.query('SELECT 1 FROM workspaces WHERE id = $1 FOR UPDATE', [LOCK_ID])

      const started = Date.now()
      const attempt = withTransaction(
        db,
        tx => tx.execute(sql`SELECT 1 FROM workspaces WHERE id = ${LOCK_ID} FOR UPDATE`),
        { lockTimeoutMs: 300 },
      )

      await expect(attempt).rejects.toMatchObject({ code: 'TEMPORARILY_UNAVAILABLE' })
      await expect(attempt).rejects.toBeInstanceOf(ApiError)
      expect(Date.now() - started).toBeLessThan(2000)
    } finally {
      await holder.query('ROLLBACK')
      holder.release()
    }
  })
})
