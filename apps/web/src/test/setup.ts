import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, vi } from 'vitest'

// Không bật globals của Vitest nên RTL không tự dọn DOM sau mỗi test.
afterEach(() => {
  cleanup()
  // Khôi phục fetch thật nếu test đã thay bằng bản giả.
  vi.unstubAllGlobals()
})
