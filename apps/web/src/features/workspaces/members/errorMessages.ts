import { isApiError, NetworkError, TimeoutError } from '@/lib/api/errors'

export type MemberAction = 'load' | 'changeRole' | 'remove' | 'leave' | 'transfer'

const VERB: Record<Exclude<MemberAction, 'load'>, string> = {
  changeRole: 'đổi vai trò',
  remove: 'gỡ thành viên',
  leave: 'rời nhóm',
  transfer: 'chuyển quyền sở hữu',
}

// Thông báo theo LOẠI lỗi (docs/API.md mục 12), không bao giờ hiển thị message thô của server hay trình duyệt.
export function describeMemberError(error: unknown, action: MemberAction): string {
  if (error instanceof NetworkError) return 'Không kết nối được máy chủ. Hãy kiểm tra mạng rồi thử lại.'

  if (error instanceof TimeoutError) {
    return action === 'load'
      ? 'Máy chủ phản hồi quá lâu. Hãy thử lại sau ít phút.'
      : `Máy chủ phản hồi quá lâu nên chưa rõ đã ${VERB[action]} chưa. Hãy tải lại trang để kiểm tra trước khi thử lại.`
  }

  if (isApiError(error)) {
    switch (error.code) {
      case 'NOT_FOUND':
        return 'Không tìm thấy người này trong nhóm (có thể họ vừa rời đi), hoặc bạn không còn là thành viên. Đã cập nhật lại.'
      case 'FORBIDDEN':
        return action === 'load'
          ? 'Bạn không có quyền xem nội dung này.'
          : `Bạn không có quyền ${VERB[action as Exclude<MemberAction, 'load'>]} (vai trò của bạn hoặc của họ có thể vừa thay đổi). Đã cập nhật lại.`
      case 'WORKSPACE_ARCHIVED':
        return 'Nhóm đã được lưu trữ. Hãy khôi phục nhóm trước khi thay đổi thành viên.'
      case 'OWNER_TRANSFER_REQUIRED':
        return 'Chủ sở hữu cần chuyển quyền sở hữu cho người khác trước khi rời nhóm hoặc đổi vai trò.'
      case 'OWNER_UNCHANGED':
        return 'Bạn đã là chủ sở hữu của nhóm này.'
      case 'USE_LEAVE_ENDPOINT':
        return 'Muốn tự rời nhóm hãy dùng nút Rời nhóm.'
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
