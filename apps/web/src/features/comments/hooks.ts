import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { taskKeys } from '@/features/tasks/api'
import { csrfTokenOf } from '@/features/workspaces/hooks'
import { isApiError } from '@/lib/api/errors'
import { retryTransient } from '@/lib/api/retry'
import { activityKeys } from '@/features/activity/api'
import { commentKeys, createComment, deleteComment, fetchComments, updateComment } from './api'

export function useComments(workspaceId: string, taskId: string, page: number) {
  return useQuery({
    queryKey: commentKeys.list(workspaceId, taskId, page),
    queryFn: ({ signal }) => fetchComments(workspaceId, taskId, page, signal),
    placeholderData: keepPreviousData,
    retry: retryTransient,
  })
}

// Server báo quyền/trạng thái đã khác giao diện (task vừa lưu trữ, mình vừa bị hạ quyền...): tải lại cả task,
// bình luận và nhóm để các nút ẩn/hiện đúng thực tế.
const STALE_UI_CODES = ['FORBIDDEN', 'NOT_FOUND', 'WORKSPACE_ARCHIVED', 'PROJECT_ARCHIVED', 'TASK_ARCHIVED'] as const

function useCommentMutation<TVars, TResult>(
  workspaceId: string,
  taskId: string,
  run: (vars: TVars, csrfToken: string | undefined) => Promise<TResult>,
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (vars: TVars) => run(vars, csrfTokenOf(queryClient)),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: commentKeys.all(workspaceId, taskId) })
      void queryClient.invalidateQueries({ queryKey: activityKeys.all(workspaceId) })
    },
    onError: error => {
      if (!STALE_UI_CODES.some(code => isApiError(error, code))) return
      void queryClient.invalidateQueries({ queryKey: taskKeys.all(workspaceId) })
    },
  })
}

export const useCreateComment = (workspaceId: string, taskId: string) =>
  useCommentMutation(workspaceId, taskId, (body: string, csrf) => createComment(workspaceId, taskId, body, csrf))
export const useUpdateComment = (workspaceId: string, taskId: string) =>
  useCommentMutation(workspaceId, taskId, (vars: { id: string; body: string }, csrf) =>
    updateComment(workspaceId, taskId, vars.id, vars.body, csrf),
  )
export const useDeleteComment = (workspaceId: string, taskId: string) =>
  useCommentMutation(workspaceId, taskId, (id: string, csrf) => deleteComment(workspaceId, taskId, id, csrf))
