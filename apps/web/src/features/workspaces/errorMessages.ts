import { isApiError, NetworkError, TimeoutError } from '@/lib/api/errors'

export type WorkspaceAction = 'load' | 'create' | 'rename' | 'archive' | 'restore'

const VERB: Record<Exclude<WorkspaceAction, 'load'>, string> = {
  create: 'tạo nhóm',
  rename: 'đổi tên nhóm',
  archive: 'lưu trữ nhóm',
  restore: 'khôi phục nhóm',
}

// Thông báo theo LOẠI lỗi (docs/API.md mục 12), không bao giờ hiển thị message thô của server hay trình duyệt.
export function describeWorkspaceError(error: unknown, action: WorkspaceAction): string {
  if (error instanceof NetworkError) {
    return 'Không kết nối được máy chủ. Hãy kiểm tra mạng rồi thử lại.'
  }

  if (error instanceof TimeoutError) {
    // Thao tác ghi: server có thể đã xử lý xong trước khi trình duyệt bỏ chờ, nên không được nói "thất bại".
    return action === 'load'
      ? 'Máy chủ phản hồi quá lâu. Hãy thử lại sau ít phút.'
      : `Máy chủ phản hồi quá lâu nên chưa rõ đã ${VERB[action]} chưa. Hãy tải lại trang để kiểm tra trước khi thử lại.`
  }

  if (isApiError(error)) {
    switch (error.code) {
      case 'NOT_FOUND':
        return 'Không tìm thấy nhóm này, hoặc bạn không còn là thành viên.'
      case 'FORBIDDEN':
        return action === 'load' ? 'Bạn không có quyền xem nội dung này.' : `Bạn không có quyền ${VERB[action as Exclude<WorkspaceAction, 'load'>]}.`
      case 'WORKSPACE_ARCHIVED':
        return 'Nhóm đã được lưu trữ. Hãy khôi phục nhóm trước khi thay đổi.'
      case 'ALREADY_ARCHIVED':
        return 'Nhóm đã được lưu trữ từ trước (có thể do người khác vừa thực hiện). Đã cập nhật lại.'
      case 'NOT_ARCHIVED':
        return 'Nhóm chưa được lưu trữ (có thể do người khác vừa khôi phục). Đã cập nhật lại.'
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
