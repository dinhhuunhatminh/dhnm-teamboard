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

export type TaskAttachment = {
  id: string
  taskId: string
  uploader: UserSummary
  fileName: string
  contentType: AttachmentContentType
  sizeBytes: number
  createdAt: string
}
