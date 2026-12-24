import type { UserSummary } from './member.js'

// Tệp đính kèm công việc (docs/MO-RONG.md mục 5). Giới hạn và danh sách loại tệp dùng chung để giao diện chặn sớm
// còn máy chủ vẫn là nơi quyết định cuối cùng.
export const ATTACHMENT_MAX_BYTES = 5 * 1024 * 1024
export const ATTACHMENT_MAX_PER_TASK = 20
export const ATTACHMENT_NAME_MAX_LENGTH = 200

export const ATTACHMENT_CONTENT_TYPES = [
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
  'application/pdf',
  'text/plain',
] as const
export type AttachmentContentType = (typeof ATTACHMENT_CONTENT_TYPES)[number]

export function isAllowedAttachmentType(value: string): value is AttachmentContentType {
  return (ATTACHMENT_CONTENT_TYPES as readonly string[]).includes(value)
}

// Đuôi tên tệp phải khớp loại đã khai. Nếu không, tệp "hoa-don.bat" khai là text/plain vẫn qua được kiểm nội dung
// và người tải về bấm đúp là chạy.
const ATTACHMENT_EXTENSIONS: Record<AttachmentContentType, readonly string[]> = {
  'image/png': ['png'],
  'image/jpeg': ['jpg', 'jpeg'],
  'image/gif': ['gif'],
  'image/webp': ['webp'],
  'application/pdf': ['pdf'],
  'text/plain': ['txt', 'log', 'md', 'csv'],
}

export function hasMatchingExtension(type: AttachmentContentType, fileName: string): boolean {
  const dot = fileName.lastIndexOf('.')
  return dot > 0 && ATTACHMENT_EXTENSIONS[type].includes(fileName.slice(dot + 1).toLowerCase())
}

export type TaskAttachment = {
  id: string
  taskId: string
  uploader: UserSummary
  fileName: string
  contentType: AttachmentContentType
  sizeBytes: number
  createdAt: string
}
