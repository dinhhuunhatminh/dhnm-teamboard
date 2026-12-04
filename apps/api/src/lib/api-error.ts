import type { Response } from 'express'

// Mã lỗi theo docs/API.md mục 4. Chỉ khai báo mã đang dùng; thêm dần khi có luồng tương ứng.
export type ApiErrorCode = 'NOT_FOUND' | 'TEMPORARILY_UNAVAILABLE' | 'INTERNAL_ERROR'

const messages: Record<ApiErrorCode, string> = {
  NOT_FOUND: 'Không tìm thấy',
  TEMPORARILY_UNAVAILABLE: 'Dịch vụ tạm thời chưa sẵn sàng',
  INTERNAL_ERROR: 'Đã xảy ra lỗi hệ thống',
}

export function sendError(res: Response, status: number, code: ApiErrorCode): void {
  res.status(status).json({
    error: {
      code,
      message: messages[code],
      requestId: res.locals.requestId as string,
    },
  })
}
