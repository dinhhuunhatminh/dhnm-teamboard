import { existsSync } from 'node:fs'
import { runMigrations } from '../src/db/migrate.js'
import { createPool } from '../src/db/pool.js'

// Chạy MỘT lần trước mọi file test: đưa database test lên migration mới nhất.
// Các file test chạy song song nên không được tự migrate (hai bên cùng CREATE TABLE sẽ va nhau).
export default async function setup() {
  if (existsSync('.env')) {
    process.loadEnvFile('.env')
  }

  const url = process.env.TEST_DATABASE_URL
  if (!url) return // Test tích hợp sẽ tự đánh dấu skipped.

  const pool = createPool(url)
  try {
    const { rows } = await pool.query<{ db: string }>('SELECT current_database() AS db')
    // Chốt chặn: không bao giờ migrate database không phải test từ bộ test.
    if (!/^teamboard_.*_test$/.test(rows[0]!.db)) {
      throw new Error('TEST_DATABASE_URL phải trỏ vào database teamboard_*_test.')
    }
    await runMigrations(pool)
  } finally {
    await pool.end()
  }
}
