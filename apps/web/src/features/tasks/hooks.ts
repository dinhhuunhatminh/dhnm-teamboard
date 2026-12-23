import { keepPreviousData, useMutation, useQueries, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { summaryKeys } from '@/features/summary/api'
import { activityKeys } from '@/features/activity/api'
import { workspaceKeys } from '@/features/workspaces/api'
import { csrfTokenOf } from '@/features/workspaces/hooks'
import { isApiError } from '@/lib/api/errors'
import { retryTransient } from '@/lib/api/retry'
import {
  archiveTask,
  createTask,
  fetchAssignableMembers,
  fetchBoardColumn,
  fetchTask,
  fetchTasks,
  moveTask,
  restoreTask,
  TASK_STATUSES_ORDER,
  taskKeys,
  updateTask,
  type Task,
  type TaskBody,
  type TaskListParams,
} from './api'
import { applyMove, type Columns, type MoveTarget } from './boardMoves'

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
  // Bảng Kanban của dự án chứa task (thẻ mới, đổi cột, lưu trữ...).
  void queryClient.invalidateQueries({ queryKey: taskKeys.board(task.workspaceId, task.projectId) })
  // Mọi thao tác ghi để lại dòng trong nhật ký hoạt động.
  void queryClient.invalidateQueries({ queryKey: activityKeys.all(task.workspaceId) })
  void queryClient.invalidateQueries({ queryKey: summaryKeys.all(task.workspaceId) })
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
  void queryClient.invalidateQueries({ queryKey: taskKeys.boards(workspaceId) })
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

// ---- Bảng Kanban ----

export function useBoard(workspaceId: string, projectId: string) {
  const results = useQueries({
    queries: TASK_STATUSES_ORDER.map(status => ({
      queryKey: taskKeys.column(workspaceId, projectId, status),
      queryFn: ({ signal }: { signal: AbortSignal }) => fetchBoardColumn(workspaceId, projectId, status, signal),
      retry: retryTransient,
    })),
  })
  const [todo, inProgress, done] = results
  const loading = results.some(result => result.isPending)
  const failed = results.find(result => result.isError && !result.data)
  const columns: Columns | null =
    todo?.data && inProgress?.data && done?.data
      ? { todo: todo.data.data, in_progress: inProgress.data.data, done: done.data.data }
      : null
  const totals = {
    todo: todo?.data?.meta.total ?? 0,
    in_progress: inProgress?.data?.meta.total ?? 0,
    done: done?.data?.meta.total ?? 0,
  }
  return { columns, totals, loading, error: failed?.error ?? null, refetch: () => results.forEach(result => void result.refetch()) }
}

type MoveVars = { task: Task; target: MoveTarget }

// Kéo thả có cập nhật tạm: thẻ nhảy sang chỗ mới ngay, server từ chối thì trả về chỗ cũ rồi tải lại bản thật.
export function useMoveTask(workspaceId: string, projectId: string) {
  const queryClient = useQueryClient()
  const boardKey = taskKeys.board(workspaceId, projectId)
  const readColumns = (): Columns | null => {
    const read = (status: Task['status']) => queryClient.getQueryData<{ data: Task[]; meta: unknown }>(taskKeys.column(workspaceId, projectId, status))
    const [todo, inProgress, done] = [read('todo'), read('in_progress'), read('done')]
    return todo && inProgress && done ? { todo: todo.data, in_progress: inProgress.data, done: done.data } : null
  }
  return useMutation({
    mutationFn: ({ task, target }: MoveVars) =>
      moveTask(workspaceId, task.id, { version: task.version, status: target.status, afterTaskId: target.afterTaskId }, csrfTokenOf(queryClient)),
    onMutate: async ({ task, target }) => {
      await queryClient.cancelQueries({ queryKey: boardKey })
      const before = readColumns()
      if (before) {
        const after = applyMove(before, task.id, target)
        for (const status of TASK_STATUSES_ORDER) {
          queryClient.setQueryData(taskKeys.column(workspaceId, projectId, status), (old: { data: Task[]; meta: unknown } | undefined) =>
            old ? { ...old, data: after[status] } : old,
          )
        }
      }
      return { before }
    },
    onError: (error, _vars, context) => {
      if (context?.before) {
        for (const status of TASK_STATUSES_ORDER) {
          queryClient.setQueryData(taskKeys.column(workspaceId, projectId, status), (old: { data: Task[]; meta: unknown } | undefined) =>
            old ? { ...old, data: context.before![status] } : old,
          )
        }
      }
      refreshWhenStale(queryClient, workspaceId, undefined, error)
    },
    // Dù thành công hay thất bại đều tải lại: thẻ cùng cột có thể đã đổi do người khác, và version phải là bản thật.
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: boardKey })
      void queryClient.invalidateQueries({ queryKey: taskKeys.lists(workspaceId) })
      void queryClient.invalidateQueries({ queryKey: activityKeys.all(workspaceId) })
      void queryClient.invalidateQueries({ queryKey: summaryKeys.all(workspaceId) })
    },
  })
}
