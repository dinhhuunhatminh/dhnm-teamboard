import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { taskKeys } from '@/features/tasks/api'
import { workspaceKeys } from '@/features/workspaces/api'
import { csrfTokenOf } from '@/features/workspaces/hooks'
import { isApiError } from '@/lib/api/errors'
import { retryTransient } from '@/lib/api/retry'
import {
  archiveProject,
  createProject,
  fetchProject,
  fetchProjects,
  projectKeys,
  restoreProject,
  updateProject,
  type Project,
  type ProjectListParams,
} from './api'

export function useProjects(workspaceId: string, params: ProjectListParams) {
  return useQuery({
    queryKey: projectKeys.list(workspaceId, params),
    queryFn: ({ signal }) => fetchProjects(workspaceId, params, signal),
    placeholderData: keepPreviousData,
    retry: retryTransient,
  })
}

export function useProject(workspaceId: string, projectId: string) {
  return useQuery({
    queryKey: projectKeys.detail(workspaceId, projectId),
    queryFn: ({ signal }) => fetchProject(workspaceId, projectId, signal),
    retry: retryTransient,
  })
}

// Sau thao tác ghi thành công: dùng NGUYÊN bản server trả về (version mới do server tăng, không tự suy đoán),
// rồi đánh dấu mọi danh sách là cũ để tải lại khi cần.
function onWritten(queryClient: QueryClient, project: Project) {
  queryClient.setQueryData(projectKeys.detail(project.workspaceId, project.id), project)
  void queryClient.invalidateQueries({ queryKey: projectKeys.lists(project.workspaceId) })
  // Lưu trữ/khôi phục project đổi trạng thái hiệu lực của mọi công việc bên trong.
  void queryClient.invalidateQueries({ queryKey: taskKeys.all(project.workspaceId) })
}

export function useCreateProject(workspaceId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: { name: string; description: string }) => createProject(workspaceId, body, csrfTokenOf(queryClient)),
    onSuccess: project => onWritten(queryClient, project),
    onError: error => refreshWhenStale(queryClient, workspaceId, undefined, error),
  })
}

// Khi server báo trạng thái/quyền/version đã khác với giao diện, tải lại để giao diện khớp thực tế. Riêng
// VERSION_CONFLICT: tải lại bản mới nhất (để lần lưu sau dùng đúng version) nhưng KHÔNG đụng tới nội dung người dùng
// đang nhập trong form: họ tự quyết định lưu đè hay dùng bản mới.
const STALE_UI_CODES = [
  'FORBIDDEN',
  'NOT_FOUND',
  'WORKSPACE_ARCHIVED',
  'PROJECT_ARCHIVED',
  'ALREADY_ARCHIVED',
  'NOT_ARCHIVED',
  'VERSION_CONFLICT',
] as const

function refreshWhenStale(queryClient: QueryClient, workspaceId: string, projectId: string | undefined, error: unknown) {
  if (!STALE_UI_CODES.some(code => isApiError(error, code))) return
  void queryClient.invalidateQueries({ queryKey: projectKeys.lists(workspaceId) })
  if (projectId) void queryClient.invalidateQueries({ queryKey: projectKeys.detail(workspaceId, projectId) })
  // Vai trò của mình hoặc trạng thái nhóm có thể đã đổi.
  void queryClient.invalidateQueries({ queryKey: workspaceKeys.detail(workspaceId) })
}

function useProjectMutation<TVars>(
  workspaceId: string,
  projectId: string,
  run: (vars: TVars, csrfToken: string | undefined) => Promise<Project>,
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (vars: TVars) => run(vars, csrfTokenOf(queryClient)),
    onSuccess: project => onWritten(queryClient, project),
    onError: error => refreshWhenStale(queryClient, workspaceId, projectId, error),
  })
}

export const useUpdateProject = (workspaceId: string, projectId: string) =>
  useProjectMutation(workspaceId, projectId, (body: { version: number; name?: string; description?: string }, csrf) =>
    updateProject(workspaceId, projectId, body, csrf),
  )
export const useArchiveProject = (workspaceId: string, projectId: string) =>
  useProjectMutation(workspaceId, projectId, (version: number, csrf) => archiveProject(workspaceId, projectId, version, csrf))
export const useRestoreProject = (workspaceId: string, projectId: string) =>
  useProjectMutation(workspaceId, projectId, (version: number, csrf) => restoreProject(workspaceId, projectId, version, csrf))
