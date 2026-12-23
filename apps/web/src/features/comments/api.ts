import type { Page, TaskComment } from '@teamboard/contracts'
import { apiFetch, apiFetchPage } from '@/lib/api/client'
import { taskKeys } from '@/features/tasks/api'

export type { TaskComment }

export const COMMENTS_PAGE_SIZE = 20

// Nằm dưới khóa task của nhóm: đổi thành viên, lưu trữ nhóm/dự án làm mới luôn bình luận; đăng xuất xóa sạch.
export const commentKeys = {
  all: (workspaceId: string, taskId: string) => [...taskKeys.all(workspaceId), 'comments', taskId] as const,
  list: (workspaceId: string, taskId: string, page: number) =>
    [...commentKeys.all(workspaceId, taskId), 'list', page] as const,
}

const base = (workspaceId: string, taskId: string) =>
  `/workspaces/${encodeURIComponent(workspaceId)}/tasks/${encodeURIComponent(taskId)}/comments`

export function fetchComments(workspaceId: string, taskId: string, page: number, signal?: AbortSignal): Promise<Page<TaskComment>> {
  return apiFetchPage<TaskComment>(`${base(workspaceId, taskId)}?page=${page}&limit=${COMMENTS_PAGE_SIZE}`, { signal })
}

export function createComment(workspaceId: string, taskId: string, body: string, csrfToken: string | undefined) {
  return apiFetch<TaskComment>(base(workspaceId, taskId), { method: 'POST', body: { body }, csrfToken })
}

export function updateComment(workspaceId: string, taskId: string, commentId: string, body: string, csrfToken: string | undefined) {
  return apiFetch<TaskComment>(`${base(workspaceId, taskId)}/${encodeURIComponent(commentId)}`, {
    method: 'PATCH',
    body: { body },
    csrfToken,
  })
}

export function deleteComment(workspaceId: string, taskId: string, commentId: string, csrfToken: string | undefined): Promise<void> {
  return apiFetch(`${base(workspaceId, taskId)}/${encodeURIComponent(commentId)}`, { method: 'DELETE', body: {}, csrfToken })
}
