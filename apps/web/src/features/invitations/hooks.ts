import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { isApiError } from '@/lib/api/errors'
import { retryTransient } from '@/lib/api/retry'
import { workspaceKeys } from '../workspaces/api'
import { csrfTokenOf } from '../workspaces/hooks'
import {
  acceptInvitation,
  createInvitation,
  fetchInvitations,
  invitationKeys,
  revokeInvitation,
  type InvitationListParams,
} from './api'
import type { AssignableRole } from '@teamboard/contracts'

export function useInvitations(workspaceId: string, params: InvitationListParams, enabled: boolean) {
  return useQuery({
    queryKey: invitationKeys.list(workspaceId, params),
    queryFn: ({ signal }) => fetchInvitations(workspaceId, params, signal),
    placeholderData: keepPreviousData,
    retry: retryTransient,
    enabled,
  })
}

// Khi server báo quyền/trạng thái đã khác giao diện (vai trò vừa đổi, nhóm vừa lưu trữ, lời mời vừa được nhận...),
// tải lại danh sách lời mời lẫn chi tiết nhóm để giao diện khớp thực tế.
const STALE_UI_CODES = ['FORBIDDEN', 'NOT_FOUND', 'WORKSPACE_ARCHIVED', 'INVITATION_ALREADY_ACCEPTED'] as const

function onFailure(queryClient: QueryClient, workspaceId: string, error: unknown) {
  if (STALE_UI_CODES.some(code => isApiError(error, code))) {
    void queryClient.invalidateQueries({ queryKey: invitationKeys.all(workspaceId) })
    void queryClient.invalidateQueries({ queryKey: workspaceKeys.detail(workspaceId) })
  }
}

export function useCreateInvitation(workspaceId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { email: string; role: AssignableRole }) =>
      createInvitation(workspaceId, input, csrfTokenOf(queryClient)),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: invitationKeys.all(workspaceId) }),
    onError: error => onFailure(queryClient, workspaceId, error),
  })
}

export function useRevokeInvitation(workspaceId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (invitationId: string) => revokeInvitation(workspaceId, invitationId, csrfTokenOf(queryClient)),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: invitationKeys.all(workspaceId) }),
    onError: error => onFailure(queryClient, workspaceId, error),
  })
}

// Nhận xong: nhóm mới có trong danh sách nhóm của tôi; dùng nguyên bản nhóm server trả về cho trang chi tiết.
export function useAcceptInvitation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (token: string) => acceptInvitation(token, csrfTokenOf(queryClient)),
    onSuccess: result => {
      queryClient.setQueryData(workspaceKeys.detail(result.workspace.id), result.workspace)
      void queryClient.invalidateQueries({ queryKey: workspaceKeys.lists() })
    },
  })
}
