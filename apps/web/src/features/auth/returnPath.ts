export const DEFAULT_RETURN_PATH = '/workspaces'

// Đường quay lại sau đăng nhập chỉ nhận đường dẫn NỘI BỘ. Nếu nhận URL tùy ý, kẻ xấu gắn địa chỉ trang giả mạo
// vào link đăng nhập và đưa người dùng sang đó ngay sau khi họ nhập đúng mật khẩu (open redirect).
// Giá trị này lấy từ state của router (do ứng dụng tự đặt khi chặn trang riêng tư), không đọc từ query string.
export function safeReturnPath(value: unknown): string {
  if (typeof value !== 'string' || value.length === 0 || value.length > 2048) return DEFAULT_RETURN_PATH

  // Phải bắt đầu bằng đúng một dấu /. "//host" và "/\host" bị trình duyệt hiểu là địa chỉ khác (protocol-relative).
  if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return DEFAULT_RETURN_PATH

  // Ký tự điều khiển (xuống dòng, tab...) có thể làm trình duyệt bỏ qua hoặc đổi cách phân tích URL.
  if (/[\u0000-\u001f\u007f\\]/.test(value)) return DEFAULT_RETURN_PATH

  // Quay lại chính trang đăng nhập/đăng ký là vòng lặp vô nghĩa.
  const pathname = value.split(/[?#]/)[0]!.toLowerCase().replace(/\/+$/, '')
  if (pathname === '/login' || pathname === '/register') return DEFAULT_RETURN_PATH

  return value
}
