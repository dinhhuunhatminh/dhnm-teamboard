import { runMigrations } from '../../apps/api/src/db/migrate.js'
import { createPool } from '../../apps/api/src/db/pool.js'
import { resolveE2eDatabaseUrl } from './support/env.js'

// Chạy MỘT lần trước toàn bộ bài E2E: đưa database E2E lên migration mới nhất rồi xóa sạch dữ liệu cũ,
// để mỗi lần chạy bắt đầu từ trạng thái trống và kết quả không phụ thuộc lần chạy trước.
export default async function globalSetup() {
  const pool = createPool(resolveE2eDatabaseUrl())
  try {
    // Chốt chặn thứ hai: kiểm tên database thật sự đang kết nối, không chỉ tên trong URL.
    const { rows } = await pool.query<{ db: string }>('SELECT current_database() AS db')
    if (rows[0]?.db !== 'teamboard_e2e_test') {
      throw new Error('Từ chối dọn dữ liệu: không phải database teamboard_e2e_test.')
    }

    await runMigrations(pool)
    // sessions có khóa ngoại tới users nên CASCADE dọn luôn phiên đăng nhập.
    await pool.query('TRUNCATE TABLE users RESTART IDENTITY CASCADE')
  } finally {
    await pool.end()
  }
}
