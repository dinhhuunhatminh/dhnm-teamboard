import { createHash, randomBytes } from 'node:crypto'

// Token đăng nhập và CSRF token đều là 32 byte ngẫu nhiên mã hóa hex = 64 ký tự (docs/TRANSACTION.md mục 7).
const TOKEN_BYTES = 32
const TOKEN_FORMAT = /^[0-9a-f]{64}$/

function randomToken(): string {
  return randomBytes(TOKEN_BYTES).toString('hex')
}

// SHA-256 của token, mã hóa hex. Database chỉ lưu giá trị này, không lưu token gốc.
// Token đã ngẫu nhiên 256 bit nên không cần salt hay hàm băm chậm như mật khẩu.
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

// Kiểm dạng trước khi băm/tra database để loại ngay giá trị rác từ cookie hoặc header.
export function isTokenFormat(value: unknown): value is string {
  return typeof value === 'string' && TOKEN_FORMAT.test(value)
}

// Token để đặt vào cookie (token) và giá trị lưu ở database (tokenHash).
export function generateSessionToken(): { token: string; tokenHash: string } {
  const token = randomToken()
  return { token, tokenHash: hashToken(token) }
}

// CSRF token độc lập với token đăng nhập: tự nó không đủ để đăng nhập, nên lưu nguyên giá trị.
export function generateCsrfToken(): string {
  return randomToken()
}

// Token lời mời có cùng dạng với token đăng nhập (32 byte ngẫu nhiên, hex) và cùng quy tắc: chỉ lưu hash.
// Token gốc nằm trong acceptUrl, trả cho người mời đúng một lần lúc tạo.
export function generateInvitationToken(): { token: string; tokenHash: string } {
  return generateSessionToken()
}
