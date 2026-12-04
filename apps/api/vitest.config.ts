import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'tests/**/*.test.ts'],
    globalSetup: ['./tests/global-setup.ts'],
    // Mỗi lần băm scrypt mất ~250 ms; test đăng nhập/đăng ký gọi nhiều lần nên cần dư thời gian.
    testTimeout: 20_000,
  },
})
