import { defineConfig, devices } from '@playwright/test'
import {
  E2E_API_ORIGIN,
  E2E_API_PORT,
  E2E_WEB_ORIGIN,
  E2E_WEB_PORT,
  resolveE2eDatabaseUrl,
} from './tests/e2e/support/env.js'

// E2E chạy trình duyệt thật qua frontend → backend → database (docs/THIET-KE.md mục 8.5).
//
// Theo docs/SEED-MIGRATION-KIEM-CHUNG.md mục 2, E2E dùng backend và database RIÊNG:
//   - database teamboard_e2e_test (global-setup migrate rồi xóa sạch dữ liệu trước mỗi lần chạy),
//   - backend cổng 3101 và frontend cổng 5174, khác cổng dev (3001/5173) để không đụng server đang dùng.
// Hai server do Playwright tự bật và tắt; reuseExistingServer = false để không bao giờ gắn nhầm vào server dev.
const databaseUrl = resolveE2eDatabaseUrl()

export default defineConfig({
  testDir: './tests/e2e',
  globalSetup: './tests/e2e/global-setup.ts',
  // Các bài test dùng chung một database nên chạy tuần tự; mỗi test tự tạo email riêng để không phụ thuộc nhau.
  fullyParallel: false,
  workers: 1,
  // Không tự thử lại: test chập chờn phải được sửa, không được che bằng retry.
  retries: 0,
  forbidOnly: Boolean(process.env.CI),
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: E2E_WEB_ORIGIN,
    // Giữ bằng chứng khi hỏng: ảnh chụp, video và trace (xem từng bước, DOM, request) để gỡ lỗi.
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    // Giao diện tiếng Việt, kiểm theo đúng ngôn ngữ người dùng thấy.
    locale: 'vi-VN',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      name: 'api',
      command: 'npx tsx src/server.ts',
      cwd: 'apps/api',
      // ready kiểm cả kết nối database, nên chỉ coi backend sẵn sàng khi DB E2E trả lời được.
      url: `${E2E_API_ORIGIN}/api/health/ready`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        ...(process.env as Record<string, string>),
        NODE_ENV: 'development',
        HOST: '127.0.0.1',
        PORT: String(E2E_API_PORT),
        DATABASE_URL: databaseUrl,
        TRUSTED_FRONTEND_ORIGINS: E2E_WEB_ORIGIN,
        // Tệp đính kèm của E2E nằm riêng, không lẫn với uploads của server dev.
        UPLOAD_DIR: 'uploads-e2e',
        // E2E đăng ký/đăng nhập nhiều lần từ một IP; nới giới hạn để test không dính 429. Cơ chế giới hạn
        // đã có test riêng ở backend (app.ratelimit.test.ts).
        RATE_LIMIT_AUTH_PER_MINUTE: '1000',
        RATE_LIMIT_GENERAL_PER_MINUTE: '10000',
      },
    },
    {
      name: 'web',
      // --bypass-lock: Vite chặn hai server dev cùng một dự án; E2E cố ý chạy ở cổng riêng song song với server dev
      // đang mở (5173) nên phải bỏ qua khóa này. Cổng 5174 đã --strictPort nên vẫn không thể đè lên server khác.
      command: `npx vite --port ${E2E_WEB_PORT} --strictPort --bypass-lock`,
      cwd: 'apps/web',
      url: E2E_WEB_ORIGIN,
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        ...(process.env as Record<string, string>),
        API_PROXY_TARGET: E2E_API_ORIGIN,
      },
    },
  ],
})
