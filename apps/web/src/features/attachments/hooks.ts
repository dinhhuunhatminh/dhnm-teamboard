import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { taskKeys } from '@/features/tasks/api'
import { csrfTokenOf } from '@/features/workspaces/hooks'
import { isApiError } from '@/lib/api/errors'
import { retryTransient } from '@/lib/api/retry'
import { activityKeys } from '@/features/activity/api'
import { attachmentKeys, deleteAttachment, fetchAttachments, uploadAttachment } from './api'

export function useAttachments(workspaceId: string, taskId: string) {
  return useQuery({
    queryKey: attachmentKeys.all(workspaceId, taskId),
    queryFn: ({ signal }) => fetchAttachments(workspaceId, taskId, signal),
    retry: retryTransient,
  })
}

// Server báo quyền/trạng thái đã khác giao diện: tải lại cả task và danh sách tệp để nút ẩn/hiện đúng thực tế.
const STALE_UI_CODES = ['FORBIDDEN', 'NOT_FOUND', 'WORKSPACE_ARCHIVED', 'PROJECT_ARCHIVED', 'TASK_ARCHIVED'] as const

function useAttachmentMutation<TVars, TResult>(
  workspaceId: string,
  taskId: string,
  run: (vars: TVars, csrfToken: string | undefined) => Promise<TResult>,
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (vars: TVars) => run(vars, csrfTokenOf(queryClient)),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: attachmentKeys.all(workspaceId, taskId) })
      void queryClient.invalidateQueries({ queryKey: activityKeys.all(workspaceId) })
    },
    onError: error => {
      if (isApiError(error, 'ATTACHMENT_LIMIT_REACHED') || STALE_UI_CODES.some(code => isApiError(error, code))) {
        void queryClient.invalidateQueries({ queryKey: taskKeys.all(workspaceId) })
      }
    },
  })
}

export const useUploadAttachment = (workspaceId: string, taskId: string) =>
  useAttachmentMutation(workspaceId, taskId, (file: File, csrf) => uploadAttachment(workspaceId, taskId, file, csrf))
export const useDeleteAttachment = (workspaceId: string, taskId: string) =>
  useAttachmentMutation(workspaceId, taskId, (id: string, csrf) => deleteAttachment(workspaceId, taskId, id, csrf))
