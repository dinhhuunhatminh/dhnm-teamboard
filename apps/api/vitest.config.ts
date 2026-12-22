import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    // Dev/test đọc thẳng mã nguồn của contracts để sửa là có hiệu lực ngay, không cần build trước.
    alias: {
      '@teamboard/contracts': fileURLToPath(new URL('../../packages/contracts/src/index.ts', import.meta.url)),
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'tests/**/*.test.ts'],
    globalSetup: ['./tests/global-setup.ts'],
    // Mỗi lần băm scrypt mất ~250 ms; test đăng nhập/đăng ký gọi nhiều lần nên cần dư thời gian.
    testTimeout: 20_000,
  },
})
