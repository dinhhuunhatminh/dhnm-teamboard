import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { isApiError } from '@/lib/api/errors'
import { retryTransient } from '@/lib/api/retry'
import { taskKeys } from '@/features/tasks/api'
import { workspaceKeys } from '../api'
import { csrfTokenOf } from '../hooks'
import {
  changeMemberRole,
  fetchMembers,
  leaveWorkspace,
  memberKeys,
  removeMember,
  transferOwner,
  type AssignableRole,
  type MemberListParams,
} from './api'

export function useMembers(workspaceId: string, params: MemberListParams) {
  return useQuery({
    queryKey: memberKeys.list(workspaceId, params),
    queryFn: ({ signal }) => fetchMembers(workspaceId, params, signal),
    placeholderData: keepPreviousData,
    retry: retryTransient,
  })
}

// Khi server báo quyền hoặc danh sách thực tế đã khác với giao diện (người khác vừa đổi vai trò, vừa gỡ ai đó...),
// tải lại cả danh sách thành viên lẫn chi tiết nhóm (vai trò của chính mình có thể đã đổi) để giao diện khớp thực tế.
const STALE_UI_CODES = ['FORBIDDEN', 'NOT_FOUND', 'WORKSPACE_ARCHIVED', 'OWNER_TRANSFER_REQUIRED'] as const

function refreshAll(queryClient: QueryClient, workspaceId: string) {
  // Thành viên bị gỡ/hạ quyền bị bỏ assignee ở phía server: mọi danh sách và chi tiết task của nhóm đã cũ.
  void queryClient.invalidateQueries({ queryKey: taskKeys.all(workspaceId) })
  void queryClient.invalidateQueries({ queryKey: memberKeys.all(workspaceId) })
  void queryClient.invalidateQueries({ queryKey: workspaceKeys.detail(workspaceId) })
  void queryClient.invalidateQueries({ queryKey: workspaceKeys.lists() })
}

function onFailure(queryClient: QueryClient, workspaceId: string, error: unknown) {
  if (STALE_UI_CODES.some(code => isApiError(error, code))) refreshAll(queryClient, workspaceId)
}

export function useChangeMemberRole(workspaceId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (vars: { userId: string; role: AssignableRole }) =>
      changeMemberRole(workspaceId, vars.userId, vars.role, csrfTokenOf(queryClient)),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: memberKeys.all(workspaceId) })
      // Hạ xuống viewer làm server bỏ assignee các task của người đó.
      void queryClient.invalidateQueries({ queryKey: taskKeys.all(workspaceId) })
    },
    onError: error => onFailure(queryClient, workspaceId, error),
  })
}

export function useRemoveMember(workspaceId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (userId: string) => removeMember(workspaceId, userId, csrfTokenOf(queryClient)),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: memberKeys.all(workspaceId) })
      // Gỡ thành viên làm server bỏ assignee các task của người đó.
      void queryClient.invalidateQueries({ queryKey: taskKeys.all(workspaceId) })
    },
    onError: error => onFailure(queryClient, workspaceId, error),
  })
}

// Rời nhóm xong người dùng không còn quyền với nhóm: bỏ hẳn cache của nhóm (không để dữ liệu nhóm nằm lại trong RAM)
// và làm mới danh sách nhóm của tôi.
export function useLeaveWorkspace(workspaceId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => leaveWorkspace(workspaceId, csrfTokenOf(queryClient)),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: workspaceKeys.detail(workspaceId) })
      queryClient.removeQueries({ queryKey: memberKeys.all(workspaceId) })
      queryClient.removeQueries({ queryKey: taskKeys.all(workspaceId) })
      void queryClient.invalidateQueries({ queryKey: workspaceKeys.lists() })
    },
    onError: error => onFailure(queryClient, workspaceId, error),
  })
}

// Server trả về nhóm với vai trò MỚI của mình (admin): dùng nguyên bản đó, các nút quản trị đổi theo ngay.
export function useTransferOwner(workspaceId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (userId: string) => transferOwner(workspaceId, userId, csrfTokenOf(queryClient)),
    onSuccess: result => {
      queryClient.setQueryData(workspaceKeys.detail(workspaceId), result.workspace)
      void queryClient.invalidateQueries({ queryKey: memberKeys.all(workspaceId) })
      void queryClient.invalidateQueries({ queryKey: workspaceKeys.lists() })
    },
    onError: error => onFailure(queryClient, workspaceId, error),
  })
}
