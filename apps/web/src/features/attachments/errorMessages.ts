import { ATTACHMENT_MAX_BYTES, ATTACHMENT_MAX_PER_TASK, hasMatchingExtension, isAllowedAttachmentType } from '@teamboard/contracts'
import { isApiError, NetworkError, TimeoutError } from '@/lib/api/errors'

export type AttachmentAction = 'load' | 'upload' | 'delete'

export const ALLOWED_TYPES_TEXT = 'ảnh PNG/JPEG/GIF/WebP, PDF hoặc văn bản thuần (.txt)'

// Chặn sớm ở trình duyệt cho đỡ tốn đường truyền; máy chủ vẫn kiểm lại tất cả. Trả null nếu hợp lệ.
export function checkFileBeforeUpload(file: File): string | null {
  if (file.size === 0) return `Tệp “${file.name}” rỗng nên không thể đính kèm.`
  if (file.size > ATTACHMENT_MAX_BYTES) return `Tệp “${file.name}” lớn hơn ${ATTACHMENT_MAX_BYTES / 1024 / 1024} MB.`
  if (!isAllowedAttachmentType(file.type)) return `Chỉ đính kèm được ${ALLOWED_TYPES_TEXT}.`
  if (!hasMatchingExtension(file.type, file.name)) return `Đuôi của tệp “${file.name}” không khớp loại tệp.`
  return null
}

// Thông báo theo LOẠI lỗi, không hiển thị message thô của server hay trình duyệt.
export function describeAttachmentError(error: unknown, action: AttachmentAction): string {
  if (error instanceof NetworkError) return 'Không kết nối được máy chủ. Hãy kiểm tra mạng rồi thử lại.'
  if (error instanceof TimeoutError) {
    return action === 'load'
      ? 'Máy chủ phản hồi quá lâu. Hãy thử lại sau ít phút.'
      : 'Máy chủ phản hồi quá lâu nên chưa rõ thao tác đã xong chưa. Hãy tải lại trang để kiểm tra trước khi thử lại.'
  }
  if (isApiError(error)) {
    switch (error.code) {
      case 'NOT_FOUND':
        return 'Không tìm thấy tệp hoặc công việc này (có thể đã bị xóa) hoặc bạn không còn là thành viên của nhóm. Đã cập nhật lại.'
      case 'FORBIDDEN':
        return action === 'load'
          ? 'Bạn không có quyền xem nội dung này.'
          : 'Bạn không có quyền thực hiện thao tác này (vai trò của bạn có thể vừa thay đổi). Đã cập nhật lại.'
      case 'WORKSPACE_ARCHIVED':
        return 'Nhóm đã được lưu trữ nên không thể thay đổi tệp đính kèm.'
      case 'PROJECT_ARCHIVED':
        return 'Dự án đã được lưu trữ nên không thể thay đổi tệp đính kèm.'
      case 'TASK_ARCHIVED':
        return 'Công việc đã được lưu trữ nên không thể thay đổi tệp đính kèm.'
      case 'BODY_TOO_LARGE':
        return `Tệp lớn hơn ${ATTACHMENT_MAX_BYTES / 1024 / 1024} MB nên không thể đính kèm.`
      case 'ATTACHMENT_TYPE_NOT_ALLOWED':
        return `Chỉ đính kèm được ${ALLOWED_TYPES_TEXT}.`
      case 'ATTACHMENT_INVALID':
        return 'Tệp không hợp lệ: nội dung hoặc đuôi tên không khớp loại tệp, tệp rỗng hoặc tên tệp không dùng được.'
      case 'ATTACHMENT_LIMIT_REACHED':
        return `Công việc đã có ${ATTACHMENT_MAX_PER_TASK} tệp, hãy xóa bớt trước khi thêm.`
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
