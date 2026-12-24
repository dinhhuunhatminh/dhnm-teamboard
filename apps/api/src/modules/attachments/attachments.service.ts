import { randomUUID } from 'node:crypto'
import {
  ATTACHMENT_MAX_BYTES,
  ATTACHMENT_MAX_PER_TASK,
  ATTACHMENT_NAME_MAX_LENGTH,
  hasMatchingExtension,
  isAllowedAttachmentType,
  type AttachmentContentType,
} from '@teamboard/contracts'
import type { Db } from '../../db/client.js'
import { ApiError } from '../../lib/api-error.js'
import { recordActivity } from '../activity/activity.service.js'
import { findTask, type TaskRow } from '../tasks/tasks.repository.js'
import { withWorkspaceLock } from '../workspaces/workspaces.lock.js'
import { findWorkspaceForUser } from '../workspaces/workspaces.repository.js'
import {
  countActive,
  findAttachment,
  insertAttachment,
  listAttachments as listAttachmentRows,
  softDeleteAttachment,
  type AttachmentRow,
} from './attachments.repository.js'
import { matchesDeclaredType, removeFile, saveFile } from './attachments.storage.js'

// Quyền (docs/MO-RONG.md mục 5): xem/tải = mọi thành viên; tải lên = owner/admin/member; xóa = người tải lên (vẫn phải
// là writer) hoặc owner/admin. Thứ tự lỗi: nhóm (404) → vai trò (403) → task (404) → [tệp (404) → 403 theo người tải]
// → nhóm/project/task lưu trữ (409) → nội dung tệp (400/415) → số lượng tối đa (409).
const isWriter = (role: string) => role === 'owner' || role === 'admin' || role === 'member'
const isModerator = (role: string) => role === 'owner' || role === 'admin'

function assertWritable(workspaceArchived: boolean, task: TaskRow) {
  if (workspaceArchived) throw new ApiError('WORKSPACE_ARCHIVED')
  if (task.projectArchivedAt) throw new ApiError('PROJECT_ARCHIVED')
  if (task.archivedAt) throw new ApiError('TASK_ARCHIVED')
}

// Tên tệp do người dùng đặt chỉ để HIỂN THỊ và đặt tên khi tải về: bỏ đường dẫn, ký tự điều khiển, cắt độ dài.
export function sanitizeFileName(raw: string): string {
  const base = raw.split(/[\\/]/).pop() ?? ''
  // eslint-disable-next-line no-control-regex
  const cleaned = base.replace(/[\u0000-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069"<>|:*?]/g, '').trim()
  const chars = Array.from(cleaned)
  if (chars.length <= ATTACHMENT_NAME_MAX_LENGTH) return cleaned
  // Cắt phần tên, giữ lại đuôi: đuôi quyết định tệp được mở bằng gì.
  const dot = cleaned.lastIndexOf('.')
  const extension = dot > 0 ? Array.from(cleaned.slice(dot)).slice(0, 10) : []
  return [...chars.slice(0, ATTACHMENT_NAME_MAX_LENGTH - extension.length), ...extension].join('').trim()
}

export async function listTaskAttachments(
  db: Db,
  input: { userId: string; workspaceId: string; taskId: string },
): Promise<AttachmentRow[]> {
  if (!(await findWorkspaceForUser(db, input.workspaceId, input.userId))) throw new ApiError('NOT_FOUND')
  if (!(await findTask(db, input.workspaceId, input.taskId))) throw new ApiError('NOT_FOUND')
  return listAttachmentRows(db, input.workspaceId, input.taskId)
}

export async function getAttachmentForDownload(
  db: Db,
  input: { userId: string; workspaceId: string; taskId: string; attachmentId: string },
): Promise<AttachmentRow> {
  if (!(await findWorkspaceForUser(db, input.workspaceId, input.userId))) throw new ApiError('NOT_FOUND')
  const attachment = await findAttachment(db, input.workspaceId, input.taskId, input.attachmentId)
  if (!attachment) throw new ApiError('NOT_FOUND')
  return attachment
}

export function uploadAttachment(
  db: Db,
  uploadDir: string,
  input: { userId: string; workspaceId: string; taskId: string; fileName: string; contentType: string; data: Buffer },
): Promise<AttachmentRow> {
  const id = randomUUID()
  let written = false
  return withWorkspaceLock(db, input, async (tx, { workspace, role }) => {
    if (!isWriter(role)) throw new ApiError('FORBIDDEN')
    const task = await findTask(tx, input.workspaceId, input.taskId)
    if (!task) throw new ApiError('NOT_FOUND')
    assertWritable(workspace.archivedAt !== null, task)

    const fileName = sanitizeFileName(input.fileName)
    if (fileName.length === 0) throw new ApiError('ATTACHMENT_INVALID')
    if (input.data.length === 0) throw new ApiError('ATTACHMENT_INVALID')
    if (input.data.length > ATTACHMENT_MAX_BYTES) throw new ApiError('BODY_TOO_LARGE')
    const type = input.contentType
    if (!isAllowedAttachmentType(type)) throw new ApiError('ATTACHMENT_TYPE_NOT_ALLOWED')
    if (!hasMatchingExtension(type as AttachmentContentType, fileName)) throw new ApiError('ATTACHMENT_INVALID')
    if (!matchesDeclaredType(type as AttachmentContentType, input.data)) throw new ApiError('ATTACHMENT_INVALID')
    if ((await countActive(tx, task.id)) >= ATTACHMENT_MAX_PER_TASK) throw new ApiError('ATTACHMENT_LIMIT_REACHED')

    await insertAttachment(tx, {
      id,
      taskId: task.id,
      uploaderId: input.userId,
      fileName,
      contentType: type,
      sizeBytes: input.data.length,
    })
    await recordActivity(tx, { workspaceId: task.workspaceId, taskId: task.id, actorId: input.userId, type: 'attachment_added', details: { fileName } })
    await saveFile(uploadDir, id, input.data)
    written = true
    return (await findAttachment(tx, input.workspaceId, task.id, id))!
  }).catch(async error => {
    // Ghi đĩa xong mà transaction lỗi (ví dụ mất kết nối lúc commit): không để lại tệp mồ côi.
    if (written) await removeFile(uploadDir, id).catch(() => {})
    throw error
  })
}

export async function deleteAttachment(
  db: Db,
  uploadDir: string,
  input: { userId: string; workspaceId: string; taskId: string; attachmentId: string },
): Promise<void> {
  await withWorkspaceLock(db, input, async (tx, { workspace, role }) => {
    const task = await findTask(tx, input.workspaceId, input.taskId)
    if (!task) throw new ApiError('NOT_FOUND')
    const attachment = await findAttachment(tx, input.workspaceId, input.taskId, input.attachmentId)
    if (!attachment) throw new ApiError('NOT_FOUND')
    const own = attachment.uploaderId === input.userId && isWriter(role)
    if (!own && !isModerator(role)) throw new ApiError('FORBIDDEN')
    assertWritable(workspace.archivedAt !== null, task)
    await softDeleteAttachment(tx, attachment.id)
    await recordActivity(tx, { workspaceId: task.workspaceId, taskId: task.id, actorId: input.userId, type: 'attachment_removed', details: { fileName: attachment.fileName } })
  })
  // Xóa nội dung sau khi commit; lỗi xóa đĩa không làm hỏng thao tác (dòng đã đánh dấu xóa).
  await removeFile(uploadDir, input.attachmentId).catch(() => {})
}
