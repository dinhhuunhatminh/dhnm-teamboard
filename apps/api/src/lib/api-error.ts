import type { ApiErrorCode, FieldError } from '@teamboard/contracts'
import type { Response } from 'express'

// Mã lỗi theo docs/API.md mục 4; DANH SÁCH MÃ nằm ở packages/contracts (dùng chung với frontend).
// Kiểu Record bắt buộc mỗi mã của contracts phải có status và thông báo ở đây, nên thêm mã mà quên khai báo sẽ lỗi biên dịch.
// Mỗi mã gắn cố định với một HTTP status để route không thể gửi sai cặp.
const errors: Record<ApiErrorCode, { status: number; message: string }> = {
  VALIDATION_ERROR: { status: 400, message: 'Dữ liệu không hợp lệ' },
  INVALID_JSON: { status: 400, message: 'Nội dung JSON không hợp lệ' },
  AUTH_REQUIRED: { status: 401, message: 'Cần đăng nhập' },
  // Dùng chung cho sai email và sai mật khẩu để không tiết lộ email nào tồn tại.
  CURRENT_PASSWORD_INVALID: { status: 400, message: 'Mật khẩu hiện tại không đúng' },
  INVALID_CREDENTIALS: { status: 401, message: 'Email hoặc mật khẩu không đúng' },
  ORIGIN_NOT_ALLOWED: { status: 403, message: 'Nguồn truy cập không được phép' },
  CLIENT_HEADER_REQUIRED: { status: 403, message: 'Thiếu thông tin ứng dụng khách' },
  CSRF_INVALID: { status: 403, message: 'Phiên làm việc không hợp lệ, vui lòng tải lại trang' },
  // Là thành viên của nhóm nhưng vai trò không đủ quyền. Người NGOÀI nhóm nhận NOT_FOUND, không phải mã này,
  // để không lộ nhóm nào tồn tại.
  FORBIDDEN: { status: 403, message: 'Bạn không có quyền thực hiện thao tác này' },
  NOT_FOUND: { status: 404, message: 'Không tìm thấy' },
  EMAIL_TAKEN: { status: 409, message: 'Email này đã được đăng ký' },
  WORKSPACE_ARCHIVED: { status: 409, message: 'Nhóm đã được lưu trữ, hãy khôi phục trước khi thay đổi' },
  ALREADY_ARCHIVED: { status: 409, message: 'Đã được lưu trữ từ trước' },
  PROJECT_ARCHIVED: { status: 409, message: 'Dự án đã được lưu trữ, hãy khôi phục trước khi thay đổi' },
  VERSION_CONFLICT: { status: 409, message: 'Dữ liệu đã được người khác thay đổi, hãy tải lại bản mới' },
  TASK_ARCHIVED: { status: 409, message: 'Công việc đã được lưu trữ, hãy khôi phục trước khi thay đổi' },
  ASSIGNEE_INVALID: { status: 400, message: 'Người được giao không hợp lệ (phải là thành viên có quyền chỉnh sửa của nhóm)' },
  NOT_ARCHIVED: { status: 409, message: 'Chưa được lưu trữ nên không cần khôi phục' },
  OWNER_TRANSFER_REQUIRED: { status: 409, message: 'Chủ sở hữu cần chuyển quyền sở hữu trước khi rời hoặc bị đổi vai trò' },
  OWNER_UNCHANGED: { status: 409, message: 'Bạn đã là chủ sở hữu của nhóm này' },
  USE_LEAVE_ENDPOINT: { status: 409, message: 'Muốn tự rời nhóm hãy dùng chức năng Rời nhóm' },
  ALREADY_MEMBER: { status: 409, message: 'Người này đã là thành viên của nhóm' },
  INVITATION_ALREADY_ACCEPTED: { status: 409, message: 'Lời mời đã được nhận, hãy quản lý vai trò trong danh sách thành viên' },
  INVITATION_INVALID: { status: 400, message: 'Lời mời không hợp lệ hoặc đã hết hạn' },
  ALREADY_AUTHENTICATED: { status: 409, message: 'Bạn đang đăng nhập, hãy đăng xuất trước khi đổi tài khoản' },
  BODY_TOO_LARGE: { status: 413, message: 'Nội dung gửi lên quá lớn' },
  ATTACHMENT_TYPE_NOT_ALLOWED: { status: 415, message: 'Loại tệp này không được phép đính kèm' },
  ATTACHMENT_INVALID: { status: 400, message: 'Tệp đính kèm không hợp lệ' },
  ATTACHMENT_LIMIT_REACHED: { status: 409, message: 'Công việc đã đạt số tệp đính kèm tối đa' },
  UNSUPPORTED_MEDIA_TYPE: { status: 415, message: 'Chỉ chấp nhận application/json' },
  RATE_LIMITED: { status: 429, message: 'Bạn thao tác quá nhanh, vui lòng thử lại sau' },
  INTERNAL_ERROR: { status: 500, message: 'Đã xảy ra lỗi hệ thống' },
  TEMPORARILY_UNAVAILABLE: { status: 503, message: 'Dịch vụ tạm thời chưa sẵn sàng' },
}

export type { ApiErrorCode, FieldError }

// Lỗi nghiệp vụ mà service/route có thể ném; error handler chung đổi thành response đúng định dạng.
// Lỗi không phải ApiError được coi là bất ngờ (500, ghi log nội bộ).
export class ApiError extends Error {
  constructor(
    readonly code: ApiErrorCode,
    readonly fields?: FieldError[],
  ) {
    super(code)
    this.name = 'ApiError'
  }
}

// fields chỉ dành cho VALIDATION_ERROR; path là tên field, không bao giờ echo giá trị người dùng nhập.
export function sendError(res: Response, code: ApiErrorCode, options?: { fields?: FieldError[] }): void {
  const { status, message } = errors[code]
  res.status(status).json({
    error: {
      code,
      message,
      ...(options?.fields ? { fields: options.fields } : {}),
      requestId: res.locals.requestId as string,
    },
  })
}
