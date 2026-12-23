import type { AttachmentContentType, TaskAttachment } from '@teamboard/contracts'
import type { AttachmentRow } from './attachments.repository.js'

export function toAttachment(row: AttachmentRow): TaskAttachment {
  return {
    id: row.id,
    taskId: row.taskId,
    uploader: { id: row.uploaderId, email: row.uploaderEmail },
    fileName: row.fileName,
    contentType: row.contentType as AttachmentContentType,
    sizeBytes: row.sizeBytes,
    createdAt: row.createdAt.toISOString(),
  }
}
