import { apiFetch, apiFetchPage, type Page } from '@/lib/api/client'

// Hình dạng công khai theo docs/API.md mục 3. Khi packages/contracts có schema dùng chung sẽ chuyển sang đó.
export type WorkspaceRole = 'owner' | 'admin' | 'member' | 'viewer'
export type Workspace = {
  id: string
  name: string
  // Vai trò của NGƯỜI ĐANG GỌI trong nhóm này.
  role: WorkspaceRole
  archivedAt: string | null
  createdAt: string
  updatedAt: string
}

export type ArchiveFilter = 'active' | 'archived' | 'all'
export type WorkspaceListParams = { page: number; q: string; archive: ArchiveFilter }

export const PAGE_SIZE = 10

// Query key có tiền tố 'workspaces': đăng xuất xóa sạch mọi key không phải 'auth' (resetPrivateState),
// nên danh sách nhóm của người trước không bao giờ hiện cho người sau.
export const workspaceKeys = {
  all: ['workspaces'] as const,
  lists: () => [...workspaceKeys.all, 'list'] as const,
  list: (params: WorkspaceListParams) => [...workspaceKeys.lists(), params] as const,
  detail: (id: string) => [...workspaceKeys.all, 'detail', id] as const,
}

export function fetchWorkspaces(params: WorkspaceListParams, signal?: AbortSignal): Promise<Page<Workspace>> {
  const query = new URLSearchParams({ page: String(params.page), limit: String(PAGE_SIZE), archive: params.archive })
  if (params.q) query.set('q', params.q)
  return apiFetchPage<Workspace>(`/workspaces?${query.toString()}`, { signal })
}

export function fetchWorkspace(id: string, signal?: AbortSignal): Promise<Workspace> {
  return apiFetch<Workspace>(`/workspaces/${encodeURIComponent(id)}`, { signal })
}

export function createWorkspace(name: string, csrfToken: string | undefined): Promise<Workspace> {
  return apiFetch<Workspace>('/workspaces', { method: 'POST', body: { name }, csrfToken })
}

export function renameWorkspace(id: string, name: string, csrfToken: string | undefined): Promise<Workspace> {
  return apiFetch<Workspace>(`/workspaces/${encodeURIComponent(id)}`, { method: 'PATCH', body: { name }, csrfToken })
}

export function archiveWorkspace(id: string, csrfToken: string | undefined): Promise<Workspace> {
  return apiFetch<Workspace>(`/workspaces/${encodeURIComponent(id)}/archive`, { method: 'POST', body: {}, csrfToken })
}

export function restoreWorkspace(id: string, csrfToken: string | undefined): Promise<Workspace> {
  return apiFetch<Workspace>(`/workspaces/${encodeURIComponent(id)}/restore`, { method: 'POST', body: {}, csrfToken })
}
