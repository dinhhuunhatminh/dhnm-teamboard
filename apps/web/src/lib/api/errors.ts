// Mã lỗi backend (docs/API.md mục 4) mà frontend rẽ nhánh. 'UNKNOWN_ERROR' dành cho phản hồi
// không đúng định dạng (ví dụ proxy trả HTML 502): không bao giờ hiển thị nội dung thô cho người dùng.
export type ApiErrorCode =
  | 'VALIDATION_ERROR'
  | 'INVALID_JSON'
  | 'AUTH_REQUIRED'
  | 'INVALID_CREDENTIALS'
  | 'ORIGIN_NOT_ALLOWED'
  | 'CLIENT_HEADER_REQUIRED'
  | 'CSRF_INVALID'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'EMAIL_TAKEN'
  | 'WORKSPACE_ARCHIVED'
  | 'ALREADY_ARCHIVED'
  | 'NOT_ARCHIVED'
  | 'ALREADY_AUTHENTICATED'
  | 'BODY_TOO_LARGE'
  | 'UNSUPPORTED_MEDIA_TYPE'
  | 'RATE_LIMITED'
  | 'TEMPORARILY_UNAVAILABLE'
  | 'INTERNAL_ERROR'
  | 'UNKNOWN_ERROR'

export type FieldError = { path: string; message: string }

// Server đã trả lời với mã lỗi HTTP. Giao diện rẽ nhánh theo `code`, không so chuỗi `message`.
export class ApiClientError extends Error {
  constructor(
    readonly status: number,
    readonly code: ApiErrorCode,
    message: string,
    readonly options: { fields?: FieldError[]; requestId?: string; retryAfterSeconds?: number } = {},
  ) {
    super(message)
    this.name = 'ApiClientError'
  }

  get fields(): FieldError[] {
    return this.options.fields ?? []
  }

  get retryAfterSeconds(): number | undefined {
    return this.options.retryAfterSeconds
  }
}

// Không nhận được phản hồi nào (mất mạng, server tắt). KHÔNG đồng nghĩa với bị đăng xuất.
export class NetworkError extends Error {
  constructor() {
    super('Không kết nối được máy chủ')
    this.name = 'NetworkError'
  }
}

// Quá thời gian chờ. Với thao tác ghi, kết quả CHƯA XÁC ĐỊNH: server có thể đã xử lý xong
// (docs/API.md mục 4), nên giao diện phải tải lại dữ liệu thay vì báo chắc chắn thất bại hay tự gửi lại.
export class TimeoutError extends Error {
  constructor() {
    super('Máy chủ phản hồi quá lâu')
    this.name = 'TimeoutError'
  }
}

export function isApiError(error: unknown, code?: ApiErrorCode): error is ApiClientError {
  return error instanceof ApiClientError && (code === undefined || error.code === code)
}
