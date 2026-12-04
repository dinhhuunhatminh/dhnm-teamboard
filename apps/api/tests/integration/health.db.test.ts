import { existsSync } from 'node:fs'
import request from 'supertest'
import { afterAll, describe, expect, it } from 'vitest'
import { createApp } from '../../src/app.js'
import { createPool } from '../../src/db/pool.js'

// Test tích hợp cần PostgreSQL thật (compose.dev.yml). Vitest chạy từ apps/api nên .env nằm ở thư mục hiện tại.
if (existsSync('.env')) {
  process.loadEnvFile('.env')
}

const testDatabaseUrl = process.env.TEST_DATABASE_URL

// Không có TEST_DATABASE_URL thì test bị đánh dấu skipped (hiện rõ trong kết quả), không giả vờ đạt.
describe.skipIf(!testDatabaseUrl)('health với PostgreSQL thật', () => {
  const pool = createPool(testDatabaseUrl ?? 'postgres://invalid')

  afterAll(async () => {
    await pool.end()
  })

  it('chỉ chạy trên database test riêng (tên bắt đầu teamboard_ và kết thúc _test)', async () => {
    const { rows } = await pool.query<{ db: string; usr: string }>(
      'SELECT current_database() AS db, current_user AS usr',
    )

    expect(rows[0]!.db).toMatch(/^teamboard_.*_test$/)
    expect(rows[0]!.usr).toBe('teamboard_app')
  })

  it('/api/health/ready trả 200 khi database thật đang chạy', async () => {
    const res = await request(createApp({ pool })).get('/api/health/ready')

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ data: { ok: true } })
  })

  it('/api/health/ready trả 503 khi không kết nối được database', async () => {
    const deadPool = createPool('postgres://teamboard_app:x@127.0.0.1:1/teamboard_integration_test')
    try {
      const res = await request(createApp({ pool: deadPool })).get('/api/health/ready')

      expect(res.status).toBe(503)
      expect(res.body.error.code).toBe('TEMPORARILY_UNAVAILABLE')
    } finally {
      await deadPool.end()
    }
  })
})
