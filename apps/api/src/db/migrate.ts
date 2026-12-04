import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { drizzle } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import type pg from 'pg'

// Thư mục chứa file SQL do drizzle-kit sinh (apps/api/drizzle), tính từ vị trí file này.
const migrationsFolder = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../drizzle')

// Chạy các migration chưa áp dụng theo thứ tự; gọi lại khi đã đủ thì không làm gì thêm.
// Server KHÔNG gọi hàm này lúc khởi động: migrate là một bước riêng, chạy một lần mỗi lượt phát hành.
export async function runMigrations(pool: pg.Pool): Promise<void> {
  await migrate(drizzle(pool), { migrationsFolder })
}
