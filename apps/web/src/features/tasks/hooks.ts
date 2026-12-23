import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { workspaceKeys } from '@/features/workspaces/api'
import { csrfTokenOf } from '@/features/workspaces/hooks'
import { isApiError } from '@/lib/api/errors'
import { retryTransient } from '@/lib/api/retry'
import {
  archiveTask,
  createTask,
  fetchAssignableMembers,
  fetchTask,
  fetchTasks,
  restoreTask,
  taskKeys,
  updateTask,
  type Task,
  type TaskBody,
  type TaskListParams,
} from './api'

export function useTasks(workspaceId: string, projectId: string | undefined, params: TaskListParams) {
  return useQuery({
    queryKey: taskKeys.list(workspaceId, projectId, params),
    queryFn: ({ signal }) => fetchTasks(workspaceId, projectId, params, signal),
    placeholderData: keepPreviousData,
    retry: retryTransient,
  })
}

export function useTask(workspaceId: string, taskId: string) {
  return useQuery({
    queryKey: taskKeys.detail(workspaceId, taskId),
    queryFn: ({ signal }) => fetchTask(workspaceId, taskId, signal),
    retry: retryTransient,
  })
}

// Danh sách người có thể được giao việc. enabled=false khi người dùng không có quyền sửa (khỏi gọi thừa).
export function useAssignableMembers(workspaceId: string, enabled = true) {
  return useQuery({
    queryKey: taskKeys.assignees(workspaceId),
    queryFn: ({ signal }) => fetchAssignableMembers(workspaceId, signal),
    enabled,
    retry: retryTransient,
  })
}

// Sau thao tác ghi thành công: dùng NGUYÊN bản server trả về (version mới do server tăng, không tự suy đoán),
// rồi đánh dấu mọi danh sách task của nhóm là cũ để tải lại khi cần.
function onWritten(queryClient: QueryClient, task: Task) {
  queryClient.setQueryData(taskKeys.detail(task.workspaceId, task.id), task)
  void queryClient.invalidateQueries({ queryKey: taskKeys.lists(task.workspaceId) })
}

// Khi server báo trạng thái/quyền/version/assignee đã khác với giao diện, tải lại để giao diện khớp thực tế. Riêng
// VERSION_CONFLICT: tải lại bản mới nhất (để lần lưu sau dùng đúng version) nhưng KHÔNG đụng tới nội dung người dùng
// đang nhập trong form: họ tự quyết định lưu đè hay dùng bản mới.
const STALE_UI_CODES = [
  'FORBIDDEN',
  'NOT_FOUND',
  'ASSIGNEE_INVALID',
  'WORKSPACE_ARCHIVED',
  'PROJECT_ARCHIVED',
  'TASK_ARCHIVED',
  'ALREADY_ARCHIVED',
  'NOT_ARCHIVED',
  'VERSION_CONFLICT',
] as const

function refreshWhenStale(queryClient: QueryClient, workspaceId: string, taskId: string | undefined, error: unknown) {
  if (!STALE_UI_CODES.some(code => isApiError(error, code))) return
  void queryClient.invalidateQueries({ queryKey: taskKeys.lists(workspaceId) })
  // Danh sách người được giao (thành viên có thể vừa rời/đổi quyền).
  void queryClient.invalidateQueries({ queryKey: taskKeys.assignees(workspaceId) })
  if (taskId) void queryClient.invalidateQueries({ queryKey: taskKeys.detail(workspaceId, taskId) })
  // Vai trò của mình hoặc trạng thái nhóm có thể đã đổi.
  void queryClient.invalidateQueries({ queryKey: workspaceKeys.detail(workspaceId) })
}

export function useCreateTask(workspaceId: string, projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: TaskBody) => createTask(workspaceId, projectId, body, csrfTokenOf(queryClient)),
    onSuccess: task => onWritten(queryClient, task),
    onError: error => refreshWhenStale(queryClient, workspaceId, undefined, error),
  })
}

function useTaskMutation<TVars>(
  workspaceId: string,
  taskId: string,
  run: (vars: TVars, csrfToken: string | undefined) => Promise<Task>,
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (vars: TVars) => run(vars, csrfTokenOf(queryClient)),
    onSuccess: task => onWritten(queryClient, task),
    onError: error => refreshWhenStale(queryClient, workspaceId, taskId, error),
  })
}

export const useUpdateTask = (workspaceId: string, taskId: string) =>
  useTaskMutation(workspaceId, taskId, (body: TaskBody & { version: number }, csrf) =>
    updateTask(workspaceId, taskId, body, csrf),
  )
export const useArchiveTask = (workspaceId: string, taskId: string) =>
  useTaskMutation(workspaceId, taskId, (version: number, csrf) => archiveTask(workspaceId, taskId, version, csrf))
export const useRestoreTask = (workspaceId: string, taskId: string) =>
  useTaskMutation(workspaceId, taskId, (version: number, csrf) => restoreTask(workspaceId, taskId, version, csrf))
