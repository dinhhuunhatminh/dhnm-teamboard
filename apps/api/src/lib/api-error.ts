import type { Response } from 'express'

// Mã lỗi theo docs/API.md mục 4. Chỉ khai báo mã đang dùng; thêm dần khi có luồng tương ứng.
// Mỗi mã gắn cố định với một HTTP status để route không thể gửi sai cặp.
const errors = {
  VALIDATION_ERROR: { status: 400, message: 'Dữ liệu không hợp lệ' },
  INVALID_JSON: { status: 400, message: 'Nội dung JSON không hợp lệ' },
  AUTH_REQUIRED: { status: 401, message: 'Cần đăng nhập' },
  ORIGIN_NOT_ALLOWED: { status: 403, message: 'Nguồn truy cập không được phép' },
  CLIENT_HEADER_REQUIRED: { status: 403, message: 'Thiếu thông tin ứng dụng khách' },
  CSRF_INVALID: { status: 403, message: 'Phiên làm việc không hợp lệ, vui lòng tải lại trang' },
  NOT_FOUND: { status: 404, message: 'Không tìm thấy' },
  BODY_TOO_LARGE: { status: 413, message: 'Nội dung gửi lên quá lớn' },
  UNSUPPORTED_MEDIA_TYPE: { status: 415, message: 'Chỉ chấp nhận application/json' },
  INTERNAL_ERROR: { status: 500, message: 'Đã xảy ra lỗi hệ thống' },
  TEMPORARILY_UNAVAILABLE: { status: 503, message: 'Dịch vụ tạm thời chưa sẵn sàng' },
} as const

export type ApiErrorCode = keyof typeof errors

export type FieldError = { path: string; message: string }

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
