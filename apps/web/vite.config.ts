import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath, URL } from 'node:url'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      // Dev, test và build đọc thẳng mã nguồn của contracts (sửa là có hiệu lực ngay, vite build đóng gói luôn vào bundle).
      '@teamboard/contracts': fileURLToPath(new URL('../../packages/contracts/src/index.ts', import.meta.url)),
    },
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    // Trình duyệt gọi /api cùng origin với trang (cổng 5173) nên cookie phiên hoạt động và không cần CORS.
    // Vite chuyển tiếp sang backend dev; Origin của trình duyệt vẫn là http://127.0.0.1:5173 và đã nằm trong
    // TRUSTED_FRONTEND_ORIGINS mặc định của backend. Khi deploy, Caddy đảm nhiệm việc này (docs/THIET-KE.md mục 8.1).
    proxy: {
      // API_PROXY_TARGET chỉ để E2E trỏ tới backend riêng (cổng khác, database teamboard_e2e_test); dev thường dùng mặc định.
      '/api': { target: process.env.API_PROXY_TARGET ?? 'http://127.0.0.1:3001' },
    },
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
    strictPort: true,
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
  },
})
