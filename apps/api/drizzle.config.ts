import { defineConfig } from 'drizzle-kit'

// Chỉ dùng để SINH migration (db:generate) từ schema; không kết nối database khi sinh.
// Chạy migration thật bằng src/db/migrate.ts để có kiểm tra đích database.
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema/index.ts',
  out: './drizzle',
})
