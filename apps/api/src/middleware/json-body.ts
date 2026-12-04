import express, { type RequestHandler } from 'express'
import { sendError } from '../lib/api-error.js'

const UNSAFE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

// Giới hạn body JSON 100 KiB (docs/API.md mục 1). Quá lớn trả 413; không dùng multipart trong MVP.
export const JSON_BODY_LIMIT = '100kb'

function isJsonContentType(header: string | undefined): boolean {
  if (!header) return false
  return header.split(';')[0]!.trim().toLowerCase() === 'application/json'
}

// Mọi thao tác ghi phải khai báo application/json. Form HTML của trang lạ chỉ gửi được
// urlencoded, multipart hoặc text/plain nên bị chặn ở đây, kể cả khi không có body.
const requireJsonContentType: RequestHandler = (req, res, next) => {
  if (UNSAFE_METHODS.has(req.method) && !isJsonContentType(req.headers['content-type'])) {
    sendError(res, 'UNSUPPORTED_MEDIA_TYPE')
    return
  }
  next()
}

// Express 5 để req.body = undefined khi không có body; thao tác không có dữ liệu coi như {}.
// Body phải là object: mảng (strict mode của express.json cho phép) bị từ chối ở đây.
const requireObjectBody: RequestHandler = (req, res, next) => {
  if (!UNSAFE_METHODS.has(req.method)) {
    next()
    return
  }
  if (req.body === undefined) {
    req.body = {}
  }
  if (req.body === null || typeof req.body !== 'object' || Array.isArray(req.body)) {
    sendError(res, 'VALIDATION_ERROR', {
      fields: [{ path: 'body', message: 'Nội dung phải là một object JSON' }],
    })
    return
  }
  next()
}

// Lỗi parse (JSON hỏng, quá lớn, charset lạ) do express.json ném ra, được error handler chung đổi thành lỗi API.
export const jsonBody: RequestHandler[] = [
  requireJsonContentType,
  express.json({ limit: JSON_BODY_LIMIT, strict: true }),
  requireObjectBody,
]
