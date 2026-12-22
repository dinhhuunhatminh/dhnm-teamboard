import { isApiError, NetworkError, TimeoutError } from '@/lib/api/errors'

export type InvitationAction = 'load' | 'create' | 'revoke' | 'accept'

const VERB: Record<Exclude<InvitationAction, 'load'>, string> = {
  create: 'tạo lời mời',
  revoke: 'thu hồi lời mời',
  accept: 'nhận lời mời',
}

// Thông báo theo LOẠI lỗi (docs/API.md mục 12), không bao giờ hiển thị message thô của server hay trình duyệt.
export function describeInvitationError(error: unknown, action: InvitationAction): string {
  if (error instanceof NetworkError) return 'Không kết nối được máy chủ. Hãy kiểm tra mạng rồi thử lại.'

  if (error instanceof TimeoutError) {
    return action === 'load'
      ? 'Máy chủ phản hồi quá lâu. Hãy thử lại sau ít phút.'
      : `Máy chủ phản hồi quá lâu nên chưa rõ đã ${VERB[action as Exclude<InvitationAction, 'load'>]} chưa. Hãy tải lại trang để kiểm tra trước khi thử lại.`
  }

  if (isApiError(error)) {
    switch (error.code) {
      case 'INVITATION_INVALID':
        // Thông báo chung có chủ đích: không cho biết lý do cụ thể (hết hạn, sai tài khoản...) để không lộ ai được mời.
        return 'Lời mời không dùng được: có thể đã hết hạn, đã bị thu hồi, đã được dùng, hoặc bạn đang đăng nhập bằng tài khoản khác với tài khoản được mời.'
      case 'ALREADY_MEMBER':
        return action === 'accept'
          ? 'Bạn đã là thành viên của nhóm này rồi nên không cần nhận lời mời.'
          : 'Người này đã là thành viên của nhóm.'
      case 'INVITATION_ALREADY_ACCEPTED':
        return 'Lời mời này đã được nhận. Muốn đổi vai trò hoặc gỡ người đó, hãy dùng danh sách thành viên. Đã cập nhật lại.'
      case 'NOT_FOUND':
        return 'Không tìm thấy lời mời hoặc nhóm này. Đã cập nhật lại.'
      case 'FORBIDDEN':
        return action === 'load'
          ? 'Bạn không có quyền xem lời mời của nhóm này.'
          : `Bạn không có quyền ${VERB[action as Exclude<InvitationAction, 'load'>]} (vai trò của bạn có thể vừa thay đổi). Đã cập nhật lại.`
      case 'WORKSPACE_ARCHIVED':
        return 'Nhóm đã được lưu trữ. Hãy khôi phục nhóm trước khi mời hoặc nhận lời mời.'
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
