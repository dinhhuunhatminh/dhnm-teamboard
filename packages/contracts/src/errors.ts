// Mã lỗi của API (docs/API.md mục 4). Backend ánh xạ mỗi mã sang HTTP status và thông báo; frontend rẽ nhánh theo mã.
// Thêm mã mới ở ĐÂY: backend (Record<ApiErrorCode, ...>) sẽ báo lỗi biên dịch cho tới khi khai báo status và thông báo.
export const API_ERROR_CODES = [
  'VALIDATION_ERROR',
  'INVALID_JSON',
  'AUTH_REQUIRED',
  'INVALID_CREDENTIALS',
  'CURRENT_PASSWORD_INVALID',
  'ORIGIN_NOT_ALLOWED',
  'CLIENT_HEADER_REQUIRED',
  'CSRF_INVALID',
  'FORBIDDEN',
  'NOT_FOUND',
  'EMAIL_TAKEN',
  'WORKSPACE_ARCHIVED',
  'ALREADY_ARCHIVED',
  'PROJECT_ARCHIVED',
  'VERSION_CONFLICT',
  'TASK_ARCHIVED',
  'ASSIGNEE_INVALID',
  'NOT_ARCHIVED',
  'OWNER_TRANSFER_REQUIRED',
  'OWNER_UNCHANGED',
  'USE_LEAVE_ENDPOINT',
  'ALREADY_MEMBER',
  'INVITATION_INVALID',
  'INVITATION_ALREADY_ACCEPTED',
  'ALREADY_AUTHENTICATED',
  'BODY_TOO_LARGE',
  'ATTACHMENT_TYPE_NOT_ALLOWED',
  'ATTACHMENT_INVALID',
  'ATTACHMENT_LIMIT_REACHED',
  'UNSUPPORTED_MEDIA_TYPE',
  'RATE_LIMITED',
  'INTERNAL_ERROR',
  'TEMPORARILY_UNAVAILABLE',
] as const

export type ApiErrorCode = (typeof API_ERROR_CODES)[number]

// path là tên field JSON (query có tiền tố "query.", path param có "params."); không bao giờ chứa giá trị người dùng nhập.
export type FieldError = { path: string; message: string }
