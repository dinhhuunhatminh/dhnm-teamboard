import type { AssignableRole, CreatedInvitation, Invitation, InvitationStatus, Member, Page, Workspace } from '@teamboard/contracts'
import { apiFetch, apiFetchPage } from '@/lib/api/client'

export type { CreatedInvitation, Invitation, InvitationStatus }

export const INVITATIONS_PAGE_SIZE = 10

export type InvitationListParams = { page: number; status: InvitationStatus | 'all' }

// Tiền tố 'workspaces' để đăng xuất xóa sạch danh sách lời mời cùng các cache riêng tư khác (resetPrivateState).
export const invitationKeys = {
  all: (workspaceId: string) => ['workspaces', 'invitations', workspaceId] as const,
  list: (workspaceId: string, params: InvitationListParams) => [...invitationKeys.all(workspaceId), params] as const,
}

const base = (workspaceId: string) => `/workspaces/${encodeURIComponent(workspaceId)}/invitations`

export function fetchInvitations(
  workspaceId: string,
  params: InvitationListParams,
  signal?: AbortSignal,
): Promise<Page<Invitation>> {
  const query = new URLSearchParams({ page: String(params.page), limit: String(INVITATIONS_PAGE_SIZE), status: params.status })
  return apiFetchPage<Invitation>(`${base(workspaceId)}?${query.toString()}`, { signal })
}

export function createInvitation(
  workspaceId: string,
  input: { email: string; role: AssignableRole },
  csrfToken: string | undefined,
): Promise<CreatedInvitation> {
  return apiFetch<CreatedInvitation>(base(workspaceId), { method: 'POST', body: input, csrfToken })
}

export function revokeInvitation(workspaceId: string, invitationId: string, csrfToken: string | undefined): Promise<Invitation> {
  return apiFetch<Invitation>(`${base(workspaceId)}/${encodeURIComponent(invitationId)}/revoke`, {
    method: 'POST',
    body: {},
    csrfToken,
  })
}

export function acceptInvitation(
  token: string,
  csrfToken: string | undefined,
): Promise<{ workspace: Workspace; membership: Member }> {
  return apiFetch<{ workspace: Workspace; membership: Member }>('/invitations/accept', {
    method: 'POST',
    body: { token },
    csrfToken,
  })
}
