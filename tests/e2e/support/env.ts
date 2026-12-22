import { existsSync } from 'node:fs'
import path from 'node:path'

// Cổng RIÊNG cho E2E, khác cổng dev (5173/3001) để không bao giờ dính server hay database đang dùng hằng ngày.
export const E2E_WEB_PORT = 5174
export const E2E_API_PORT = 3101
export const E2E_WEB_ORIGIN = `http://127.0.0.1:${E2E_WEB_PORT}`
export const E2E_API_ORIGIN = `http://127.0.0.1:${E2E_API_PORT}`
export const E2E_DATABASE_NAME = 'teamboard_e2e_test'

// Nạp apps/api/.env (bí mật nằm ở đó, đã gitignore). loadEnvFile không ghi đè biến đã có sẵn trong môi trường.
export function loadApiEnv(): void {
  // Playwright luôn chạy từ thư mục gốc dự án (nơi có playwright.config.ts).
  const file = path.resolve(process.cwd(), 'apps/api/.env')
  if (existsSync(file)) process.loadEnvFile(file)
}

// Lấy URL database E2E. Ưu tiên E2E_DATABASE_URL; nếu chưa khai báo thì suy ra từ TEST_DATABASE_URL
// (cùng máy chủ, cùng role) bằng cách đổi tên database. Luôn kiểm tên để không lỡ trỏ vào database khác.
export function resolveE2eDatabaseUrl(): string {
  loadApiEnv()

  let url = process.env.E2E_DATABASE_URL
  if (!url) {
    const base = process.env.TEST_DATABASE_URL
    if (!base) {
      throw new Error('Thiếu E2E_DATABASE_URL (hoặc TEST_DATABASE_URL để suy ra) trong apps/api/.env.')
    }
    const derived = new URL(base)
    derived.pathname = `/${E2E_DATABASE_NAME}`
    url = derived.toString()
  }

  const name = decodeURIComponent(new URL(url).pathname.slice(1))
  if (name !== E2E_DATABASE_NAME) {
    throw new Error(`Từ chối: E2E chỉ được chạy trên database ${E2E_DATABASE_NAME}, nhưng URL trỏ tới "${name}".`)
  }
  return url
}
