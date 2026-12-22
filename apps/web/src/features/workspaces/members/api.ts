import type { AssignableRole, Member, Page, Workspace, WorkspaceRole } from '@teamboard/contracts'
import { apiFetch, apiFetchPage } from '@/lib/api/client'

export type { AssignableRole, Member }

export const MEMBERS_PAGE_SIZE = 10

export type MemberListParams = { page: number; role: WorkspaceRole | 'all' }

// Tiền tố 'workspaces' để đăng xuất xóa sạch danh sách thành viên cùng các cache riêng tư khác (resetPrivateState).
export const memberKeys = {
  all: (workspaceId: string) => ['workspaces', 'members', workspaceId] as const,
  list: (workspaceId: string, params: MemberListParams) => [...memberKeys.all(workspaceId), params] as const,
}

const base = (workspaceId: string) => `/workspaces/${encodeURIComponent(workspaceId)}`

export function fetchMembers(workspaceId: string, params: MemberListParams, signal?: AbortSignal): Promise<Page<Member>> {
  const query = new URLSearchParams({ page: String(params.page), limit: String(MEMBERS_PAGE_SIZE) })
  if (params.role !== 'all') query.set('role', params.role)
  return apiFetchPage<Member>(`${base(workspaceId)}/members?${query.toString()}`, { signal })
}

export function changeMemberRole(
  workspaceId: string,
  userId: string,
  role: AssignableRole,
  csrfToken: string | undefined,
): Promise<Member> {
  return apiFetch<Member>(`${base(workspaceId)}/members/${encodeURIComponent(userId)}/role`, {
    method: 'PATCH',
    body: { role },
    csrfToken,
  })
}

export function removeMember(workspaceId: string, userId: string, csrfToken: string | undefined): Promise<void> {
  return apiFetch(`${base(workspaceId)}/members/${encodeURIComponent(userId)}`, { method: 'DELETE', body: {}, csrfToken })
}

export function leaveWorkspace(workspaceId: string, csrfToken: string | undefined): Promise<void> {
  return apiFetch(`${base(workspaceId)}/leave`, { method: 'POST', body: {}, csrfToken })
}

export function transferOwner(
  workspaceId: string,
  userId: string,
  csrfToken: string | undefined,
): Promise<{ workspace: Workspace; owner: Member }> {
  return apiFetch<{ workspace: Workspace; owner: Member }>(`${base(workspaceId)}/transfer-owner`, {
    method: 'POST',
    body: { userId },
    csrfToken,
  })
}
