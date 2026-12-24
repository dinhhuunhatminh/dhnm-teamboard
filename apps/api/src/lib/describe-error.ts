// Mô tả lỗi để ghi log mà không lộ dữ liệu. Lỗi truy vấn của Drizzle in kèm toàn bộ tham số (hash mật khẩu, hash
// token phiên, CSRF token, email), còn thông báo của PostgreSQL có thể nhắc lại giá trị. Với lỗi database chỉ giữ
// mã lỗi, tên ràng buộc và câu SQL chứa chỗ giữ ($1, $2).
export function describeError(error: unknown): string {
  if (!(error instanceof Error)) return 'unknown'
  const { query } = error as { query?: unknown }
  const source = (error.cause ?? error) as { code?: unknown; constraint?: unknown; severity?: unknown }
  const isDatabase = typeof query === 'string' || typeof source.severity === 'string'
  if (!isDatabase) return error.message
  return [
    'database error',
    typeof source.code === 'string' ? `code=${source.code}` : '',
    typeof source.constraint === 'string' ? `constraint=${source.constraint}` : '',
    typeof query === 'string' ? `query=${query}` : '',
  ]
    .filter(Boolean)
    .join(' ')
}
