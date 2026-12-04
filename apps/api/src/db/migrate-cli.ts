import { existsSync } from 'node:fs'
import { createPool } from './pool.js'
import { runMigrations } from './migrate.js'

// Chạy từ thư mục apps/api (npm run db:migrate --workspace=@teamboard/api).
if (existsSync('.env')) {
  process.loadEnvFile('.env')
}

const useTest = process.argv.includes('--test')
const variable = useTest ? 'TEST_DATABASE_URL' : 'DATABASE_URL'
const url = process.env[variable]

if (!url) {
  console.error(`Thiếu ${variable}.`)
  process.exit(1)
}

// Chỉ in máy chủ và tên database để người chạy biết mình đang tác động vào đâu; không in mật khẩu.
const target = new URL(url)
const databaseName = decodeURIComponent(target.pathname.slice(1))

if (!databaseName.startsWith('teamboard_')) {
  console.error('Từ chối: tên database phải bắt đầu bằng teamboard_.')
  process.exit(1)
}
if (useTest && !databaseName.endsWith('_test')) {
  console.error('Từ chối: --test chỉ được chạy trên database có tên kết thúc _test.')
  process.exit(1)
}

console.log(`Migrate ${target.hostname}:${target.port}/${databaseName} ...`)

const pool = createPool(url)
try {
  await runMigrations(pool)
  console.log('Xong.')
} catch (error) {
  console.error('Migration lỗi:', error instanceof Error ? error.message : 'không rõ nguyên nhân')
  process.exitCode = 1
} finally {
  await pool.end()
}
