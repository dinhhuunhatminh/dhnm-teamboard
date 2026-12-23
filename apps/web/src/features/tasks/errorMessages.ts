import { isApiError, NetworkError, TimeoutError } from '@/lib/api/errors'

export type TaskAction = 'load' | 'create' | 'update' | 'archive' | 'restore'

const VERB: Record<Exclude<TaskAction, 'load'>, string> = {
  create: 'tạo công việc',
  update: 'lưu thay đổi',
  archive: 'lưu trữ công việc',
  restore: 'khôi phục công việc',
}

// Thông báo theo LOẠI lỗi (docs/API.md mục 12), không bao giờ hiển thị message thô của server hay trình duyệt.
export function describeTaskError(error: unknown, action: TaskAction): string {
  if (error instanceof NetworkError) return 'Không kết nối được máy chủ. Hãy kiểm tra mạng rồi thử lại.'

  if (error instanceof TimeoutError) {
    return action === 'load'
      ? 'Máy chủ phản hồi quá lâu. Hãy thử lại sau ít phút.'
      : `Máy chủ phản hồi quá lâu nên chưa rõ đã ${VERB[action]} chưa. Hãy tải lại trang để kiểm tra trước khi thử lại.`
  }

  if (isApiError(error)) {
    switch (error.code) {
      case 'NOT_FOUND':
        return 'Không tìm thấy công việc này, hoặc bạn không còn là thành viên của nhóm.'
      case 'FORBIDDEN':
        return action === 'load'
          ? 'Bạn không có quyền xem nội dung này.'
          : `Bạn không có quyền ${VERB[action as Exclude<TaskAction, 'load'>]} (vai trò của bạn có thể vừa thay đổi). Đã cập nhật lại.`
      case 'ASSIGNEE_INVALID':
        return 'Người được giao không còn hợp lệ (họ có thể vừa rời nhóm hoặc chỉ còn quyền xem). Hãy chọn người khác. Danh sách đã được cập nhật.'
      case 'WORKSPACE_ARCHIVED':
        return 'Nhóm đã được lưu trữ. Hãy khôi phục nhóm trước khi thay đổi công việc.'
      case 'PROJECT_ARCHIVED':
        return 'Dự án đã được lưu trữ. Hãy khôi phục dự án trước khi thay đổi công việc.'
      case 'TASK_ARCHIVED':
        return 'Công việc đã được lưu trữ (có thể do người khác vừa thực hiện). Hãy khôi phục trước khi sửa. Đã cập nhật lại.'
      case 'ALREADY_ARCHIVED':
        return 'Công việc đã được lưu trữ từ trước (có thể do người khác vừa thực hiện). Đã cập nhật lại.'
      case 'NOT_ARCHIVED':
        return 'Công việc chưa được lưu trữ (có thể do người khác vừa khôi phục). Đã cập nhật lại.'
      case 'VERSION_CONFLICT':
        return 'Công việc vừa được người khác thay đổi (hoặc người được giao vừa bị gỡ khỏi nhóm) nên bản bạn đang sửa đã cũ. Bản mới nhất đã được tải về; nội dung bạn nhập vẫn được giữ lại.'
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
