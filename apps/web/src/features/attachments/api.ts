import type { TaskAttachment } from '@teamboard/contracts'
import { apiFetch } from '@/lib/api/client'
import { taskKeys } from '@/features/tasks/api'

export type { TaskAttachment }

// Nằm dưới khóa task của nhóm: đổi thành viên, lưu trữ nhóm/dự án làm mới luôn danh sách tệp; đăng xuất xóa sạch.
export const attachmentKeys = {
  all: (workspaceId: string, taskId: string) => [...taskKeys.all(workspaceId), 'attachments', taskId] as const,
}

const base = (workspaceId: string, taskId: string) =>
  `/workspaces/${encodeURIComponent(workspaceId)}/tasks/${encodeURIComponent(taskId)}/attachments`

// Đường dẫn tải về (liên kết thường: cookie phiên tự đi kèm, máy chủ luôn trả dạng tải xuống).
export const downloadUrl = (workspaceId: string, taskId: string, attachmentId: string) =>
  `/api${base(workspaceId, taskId)}/${encodeURIComponent(attachmentId)}/download`

export function fetchAttachments(workspaceId: string, taskId: string, signal?: AbortSignal): Promise<TaskAttachment[]> {
  return apiFetch<TaskAttachment[]>(base(workspaceId, taskId), { signal })
}

const UPLOAD_TIMEOUT_MS = 60_000

export function uploadAttachment(workspaceId: string, taskId: string, file: File, csrfToken: string | undefined) {
  return apiFetch<TaskAttachment>(base(workspaceId, taskId), {
    method: 'POST',
    csrfToken,
    timeoutMs: UPLOAD_TIMEOUT_MS,
    raw: { data: file, contentType: file.type, headers: { 'X-File-Name': encodeURIComponent(file.name) } },
  })
}

export function deleteAttachment(workspaceId: string, taskId: string, attachmentId: string, csrfToken: string | undefined): Promise<void> {
  return apiFetch(`${base(workspaceId, taskId)}/${encodeURIComponent(attachmentId)}`, { method: 'DELETE', body: {}, csrfToken })
}
