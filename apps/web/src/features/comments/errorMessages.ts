import { isApiError, NetworkError, TimeoutError } from '@/lib/api/errors'

export type CommentAction = 'load' | 'create' | 'update' | 'delete'
const VERB = { create: 'gửi bình luận', update: 'lưu bình luận', delete: 'xóa bình luận' } as const

// Thông báo theo LOẠI lỗi, không hiển thị message thô của server hay trình duyệt.
export function describeCommentError(error: unknown, action: CommentAction): string {
  if (error instanceof NetworkError) return 'Không kết nối được máy chủ. Hãy kiểm tra mạng rồi thử lại.'
  if (error instanceof TimeoutError) {
    return action === 'load'
      ? 'Máy chủ phản hồi quá lâu. Hãy thử lại sau ít phút.'
      : `Máy chủ phản hồi quá lâu nên chưa rõ đã ${VERB[action]} chưa. Hãy tải lại trang để kiểm tra trước khi thử lại.`
  }
  if (isApiError(error)) {
    switch (error.code) {
      case 'NOT_FOUND':
        return 'Không tìm thấy bình luận này (có thể đã bị xóa) hoặc bạn không còn là thành viên của nhóm. Đã cập nhật lại.'
      case 'FORBIDDEN':
        return action === 'load'
          ? 'Bạn không có quyền xem nội dung này.'
          : `Bạn không có quyền ${VERB[action as Exclude<CommentAction, 'load'>]} (vai trò của bạn có thể vừa thay đổi). Đã cập nhật lại.`
      case 'WORKSPACE_ARCHIVED':
        return 'Nhóm đã được lưu trữ nên không thể bình luận.'
      case 'PROJECT_ARCHIVED':
        return 'Dự án đã được lưu trữ nên không thể bình luận.'
      case 'TASK_ARCHIVED':
        return 'Công việc đã được lưu trữ nên không thể bình luận.'
      case 'RATE_LIMITED':
        return error.retryAfterSeconds
          ? `Bạn thao tác quá nhanh. Vui lòng thử lại sau ${error.retryAfterSeconds} giây.`
          : 'Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút.'
      case 'TEMPORARILY_UNAVAILABLE':
        return 'Máy chủ đang bận. Hãy thử lại sau ít phút.'
      case 'CSRF_INVALID':
        return 'Phiên làm việc đã đổi. Hãy thử lại thao tác.'
      default:
        return 'Máy chủ đang gặp sự cố. Vui lòng thử lại sau.'
    }
  }
  return 'Đã xảy ra lỗi không xác định. Vui lòng thử lại.'
}
