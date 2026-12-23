import type { Page, Project } from '@teamboard/contracts'
import { apiFetch, apiFetchPage } from '@/lib/api/client'

export type { Project }

export type ArchiveFilter = 'active' | 'archived' | 'all'
export type ProjectListParams = { page: number; q: string; archive: ArchiveFilter }

export const PROJECTS_PAGE_SIZE = 10

// Tiền tố 'workspaces' để đăng xuất xóa sạch cache project cùng các cache riêng tư khác (resetPrivateState).
export const projectKeys = {
  all: (workspaceId: string) => ['workspaces', 'projects', workspaceId] as const,
  lists: (workspaceId: string) => [...projectKeys.all(workspaceId), 'list'] as const,
  list: (workspaceId: string, params: ProjectListParams) => [...projectKeys.lists(workspaceId), params] as const,
  detail: (workspaceId: string, projectId: string) => [...projectKeys.all(workspaceId), 'detail', projectId] as const,
}

const base = (workspaceId: string) => `/workspaces/${encodeURIComponent(workspaceId)}/projects`
const one = (workspaceId: string, projectId: string) => `${base(workspaceId)}/${encodeURIComponent(projectId)}`

export function fetchProjects(workspaceId: string, params: ProjectListParams, signal?: AbortSignal): Promise<Page<Project>> {
  const query = new URLSearchParams({
    page: String(params.page),
    limit: String(PROJECTS_PAGE_SIZE),
    archive: params.archive,
  })
  if (params.q) query.set('q', params.q)
  return apiFetchPage<Project>(`${base(workspaceId)}?${query.toString()}`, { signal })
}

export function fetchProject(workspaceId: string, projectId: string, signal?: AbortSignal): Promise<Project> {
  return apiFetch<Project>(one(workspaceId, projectId), { signal })
}

export function createProject(
  workspaceId: string,
  body: { name: string; description: string },
  csrfToken: string | undefined,
): Promise<Project> {
  return apiFetch<Project>(base(workspaceId), { method: 'POST', body, csrfToken })
}

// Mọi thao tác sửa/lưu trữ/khôi phục đều gửi kèm version ĐANG THẤY: server so với version hiện tại, khác thì 409.
export function updateProject(
  workspaceId: string,
  projectId: string,
  body: { version: number; name?: string; description?: string },
  csrfToken: string | undefined,
): Promise<Project> {
  return apiFetch<Project>(one(workspaceId, projectId), { method: 'PATCH', body, csrfToken })
}

export function archiveProject(workspaceId: string, projectId: string, version: number, csrfToken: string | undefined) {
  return apiFetch<Project>(`${one(workspaceId, projectId)}/archive`, { method: 'POST', body: { version }, csrfToken })
}

export function restoreProject(workspaceId: string, projectId: string, version: number, csrfToken: string | undefined) {
  return apiFetch<Project>(`${one(workspaceId, projectId)}/restore`, { method: 'POST', body: { version }, csrfToken })
}
