import { describe, expect, it } from 'vitest'
import { DEFAULT_RETURN_PATH, safeReturnPath } from './returnPath'

describe('safeReturnPath', () => {
  it('chấp nhận đường dẫn nội bộ, giữ nguyên query và hash', () => {
    for (const path of ['/workspaces', '/w/abc/projects/1', '/w/abc?page=2#top', '/loginx', '/a/login']) {
      expect(safeReturnPath(path)).toBe(path)
    }
  })

  it('giá trị không phải chuỗi hoặc rỗng thì về mặc định', () => {
    for (const value of [undefined, null, 123, {}, ['/a'], '']) {
      expect(safeReturnPath(value)).toBe(DEFAULT_RETURN_PATH)
    }
  })

  const malicious: Record<string, string> = {
    'URL tuyệt đối': 'https://evil.example.com',
    'URL tuyệt đối có đường dẫn': 'https://evil.example.com/workspaces',
    'protocol-relative': '//evil.example.com',
    'protocol-relative nhiều dấu /': '///evil.example.com',
    'dấu gạch ngược': '/\\evil.example.com',
    'gạch ngược ở giữa': '/a\\evil.example.com',
    'javascript:': 'javascript:alert(1)',
    'data:': 'data:text/html,<script>alert(1)</script>',
    'thiếu dấu / đầu': 'workspaces',
    'khoảng trắng ở đầu': ' /workspaces',
    'tab chèn vào': '/\t/evil.example.com',
    'xuống dòng': '/ok\nbad',
    'ký tự điều khiển': '/ok\u0000bad',
    'quá dài': '/' + 'a'.repeat(3000),
  }
  for (const [name, value] of Object.entries(malicious)) {
    it(`từ chối ${name}`, () => {
      expect(safeReturnPath(value)).toBe(DEFAULT_RETURN_PATH)
    })
  }

  it('không quay lại chính trang đăng nhập/đăng ký (kể cả hoa/thường, dấu / cuối, query, hash)', () => {
    for (const path of ['/login', '/LOGIN', '/login/', '/login?x=1', '/register#a', '/Register/']) {
      expect(safeReturnPath(path)).toBe(DEFAULT_RETURN_PATH)
    }
  })
})
