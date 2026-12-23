import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { authKeys, type SessionBootstrap } from '@/features/auth/api'
import { isApiError } from '@/lib/api/errors'
import { retryTransient } from '@/lib/api/retry'
import { projectKeys } from '@/features/projects/api'
import { taskKeys } from '@/features/tasks/api'
import {
  archiveWorkspace,
  createWorkspace,
  fetchWorkspace,
  fetchWorkspaces,
  renameWorkspace,
  restoreWorkspace,
  workspaceKeys,
  type Workspace,
  type WorkspaceListParams,
} from './api'

// CSRF token của phiên hiện tại nằm trong cache phiên (RAM). Đọc tại thời điểm gửi để luôn dùng bản mới nhất.
export function csrfTokenOf(queryClient: QueryClient): string | undefined {
  return queryClient.getQueryData<SessionBootstrap | null>(authKeys.session)?.csrfToken
}

export function useWorkspaceList(params: WorkspaceListParams) {
  return useQuery({
    queryKey: workspaceKeys.list(params),
    queryFn: ({ signal }) => fetchWorkspaces(params, signal),
    // Đổi trang/bộ lọc: giữ danh sách cũ trên màn hình cho tới khi có dữ liệu mới, tránh nhấp nháy về "đang tải".
    placeholderData: keepPreviousData,
    retry: retryTransient,
  })
}

export function useWorkspaceDetail(id: string) {
  return useQuery({
    queryKey: workspaceKeys.detail(id),
    queryFn: ({ signal }) => fetchWorkspace(id, signal),
    retry: retryTransient,
  })
}

// Sau thao tác ghi thành công: dùng NGUYÊN bản nhóm server trả về (không tự suy đoán), rồi đánh dấu mọi danh sách
// là cũ để tải lại khi cần (tên/trạng thái lưu trữ ảnh hưởng tới kết quả lọc và tìm kiếm).
function onWorkspaceWritten(queryClient: QueryClient, workspace: Workspace) {
  queryClient.setQueryData(workspaceKeys.detail(workspace.id), workspace)
  void queryClient.invalidateQueries({ queryKey: workspaceKeys.lists() })
  // Lưu trữ/khôi phục nhóm đổi trạng thái hiệu lực của MỌI dự án trong nhóm (effectiveArchived, lọc archive),
  // nên danh sách dự án đã cache của nhóm này phải được tải lại.
  void queryClient.invalidateQueries({ queryKey: projectKeys.all(workspace.id) })
  // Và của mọi công việc trong nhóm (effectiveArchived, lọc archive).
  void queryClient.invalidateQueries({ queryKey: taskKeys.all(workspace.id) })
}

export function useCreateWorkspace() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (name: string) => createWorkspace(name, csrfTokenOf(queryClient)),
    onSuccess: workspace => onWorkspaceWritten(queryClient, workspace),
  })
}

// Các thao tác trên một nhóm có sẵn. Khi server báo trạng thái/quyền đã khác với những gì giao diện đang thấy
// (người khác vừa lưu trữ, vừa đổi quyền, vừa xóa mình khỏi nhóm), tải lại chi tiết để giao diện khớp thực tế.
const STALE_UI_CODES = ['FORBIDDEN', 'NOT_FOUND', 'WORKSPACE_ARCHIVED', 'ALREADY_ARCHIVED', 'NOT_ARCHIVED'] as const

function useWorkspaceMutation<TVars>(id: string, run: (vars: TVars, csrfToken: string | undefined) => Promise<Workspace>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (vars: TVars) => run(vars, csrfTokenOf(queryClient)),
    onSuccess: workspace => onWorkspaceWritten(queryClient, workspace),
    onError: error => {
      if (STALE_UI_CODES.some(code => isApiError(error, code))) {
        void queryClient.invalidateQueries({ queryKey: workspaceKeys.detail(id) })
        void queryClient.invalidateQueries({ queryKey: workspaceKeys.lists() })
      }
    },
  })
}

export const useRenameWorkspace = (id: string) =>
  useWorkspaceMutation(id, (name: string, csrf) => renameWorkspace(id, name, csrf))
export const useArchiveWorkspace = (id: string) =>
  useWorkspaceMutation(id, (_: void, csrf) => archiveWorkspace(id, csrf))
export const useRestoreWorkspace = (id: string) =>
  useWorkspaceMutation(id, (_: void, csrf) => restoreWorkspace(id, csrf))
