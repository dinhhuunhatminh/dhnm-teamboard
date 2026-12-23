import { isApiError, NetworkError, TimeoutError } from '@/lib/api/errors'

// Thông báo cho người dùng theo LOẠI lỗi (docs/API.md mục 12). Không bao giờ hiển thị message thô của server
// hay của trình duyệt. Phần lỗi từng field (VALIDATION_ERROR, EMAIL_TAKEN) do form tự gắn vào ô nhập.
export function describeAuthError(error: unknown, action: 'login' | 'register'): string {
  if (error instanceof NetworkError) {
    return 'Không kết nối được máy chủ. Hãy kiểm tra mạng rồi thử lại.'
  }

  if (error instanceof TimeoutError) {
    // Kết quả chưa xác định: server có thể đã xử lý xong trước khi trình duyệt bỏ chờ.
    return action === 'register'
      ? 'Máy chủ phản hồi quá lâu nên chưa rõ tài khoản đã được tạo chưa. Hãy thử đăng nhập trước khi đăng ký lại.'
      : 'Máy chủ phản hồi quá lâu. Hãy thử lại sau ít phút.'
  }

  if (isApiError(error)) {
    switch (error.code) {
      case 'INVALID_CREDENTIALS':
        return 'Email hoặc mật khẩu không đúng.'
      case 'RATE_LIMITED':
        return error.retryAfterSeconds
          ? `Bạn thao tác quá nhanh. Vui lòng thử lại sau ${error.retryAfterSeconds} giây.`
          : 'Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút.'
      case 'ALREADY_AUTHENTICATED':
        return 'Bạn đang đăng nhập. Đang chuyển hướng...'
      case 'ORIGIN_NOT_ALLOWED':
      case 'CLIENT_HEADER_REQUIRED':
        return 'Không thể gửi yêu cầu từ địa chỉ này. Hãy mở TeamBoard bằng địa chỉ chính thức.'
      default:
        return 'Máy chủ đang gặp sự cố. Vui lòng thử lại sau.'
    }
  }

  return 'Đã xảy ra lỗi không xác định. Vui lòng thử lại.'
}

// Thông báo cho trang Tài khoản. Sai mật khẩu hiện tại do form gắn vào ô nhập, không đi qua hàm này.
export function describeAccountError(error: unknown, action: 'change-password' | 'logout-all'): string {
  if (error instanceof NetworkError) return 'Không kết nối được máy chủ. Hãy kiểm tra mạng rồi thử lại.'
  if (error instanceof TimeoutError) {
    return action === 'change-password'
      ? 'Máy chủ phản hồi quá lâu nên chưa rõ mật khẩu đã được đổi chưa. Hãy thử đăng nhập lại bằng mật khẩu mới trước khi đổi lần nữa.'
      : 'Máy chủ phản hồi quá lâu. Hãy thử lại sau ít phút.'
  }
  if (isApiError(error)) {
    switch (error.code) {
      case 'RATE_LIMITED':
        return error.retryAfterSeconds
          ? `Bạn thao tác quá nhanh. Vui lòng thử lại sau ${error.retryAfterSeconds} giây.`
          : 'Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút.'
      case 'CSRF_INVALID':
        return 'Phiên làm việc đã đổi. Hãy thử lại thao tác.'
      case 'TEMPORARILY_UNAVAILABLE':
        return 'Máy chủ đang bận. Hãy thử lại sau ít phút.'
      default:
        return 'Máy chủ đang gặp sự cố. Vui lòng thử lại sau.'
    }
  }
  return 'Đã xảy ra lỗi không xác định. Vui lòng thử lại.'
}
