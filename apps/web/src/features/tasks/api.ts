import type { Member, Page, Task, TaskStatus } from '@teamboard/contracts'
import { apiFetch, apiFetchPage } from '@/lib/api/client'

export type { Task, TaskStatus }

export type ArchiveFilter = 'active' | 'archived' | 'all'
export type TaskSort = 'createdAt' | 'updatedAt' | 'title' | 'dueDate'
export type TaskListParams = {
  page: number
  q: string
  status: TaskStatus | 'all'
  // 'all' = không lọc; 'me' và 'unassigned' do backend hiểu; còn lại là UUID.
  assignee: 'all' | 'me' | 'unassigned' | string
  archive: ArchiveFilter
  sort: TaskSort
  order: 'asc' | 'desc'
}

export const TASKS_PAGE_SIZE = 10

export const DEFAULT_TASK_PARAMS: TaskListParams = {
  page: 1,
  q: '',
  status: 'all',
  assignee: 'all',
  archive: 'active',
  sort: 'createdAt',
  order: 'desc',
}

// Tiền tố 'workspaces' để đăng xuất xóa sạch cache task cùng các cache riêng tư khác (resetPrivateState); khóa
// theo nhóm để các thay đổi thành viên/lưu trữ làm mới đúng phần cần thiết.
export const taskKeys = {
  all: (workspaceId: string) => ['workspaces', 'tasks', workspaceId] as const,
  lists: (workspaceId: string) => [...taskKeys.all(workspaceId), 'list'] as const,
  list: (workspaceId: string, projectId: string | undefined, params: TaskListParams) =>
    [...taskKeys.lists(workspaceId), projectId ?? 'all-projects', params] as const,
  detail: (workspaceId: string, taskId: string) => [...taskKeys.all(workspaceId), 'detail', taskId] as const,
  assignees: (workspaceId: string) => [...taskKeys.all(workspaceId), 'assignees'] as const,
}

const base = (workspaceId: string) => `/workspaces/${encodeURIComponent(workspaceId)}`
const one = (workspaceId: string, taskId: string) => `${base(workspaceId)}/tasks/${encodeURIComponent(taskId)}`

export function fetchTasks(
  workspaceId: string,
  projectId: string | undefined,
  params: TaskListParams,
  signal?: AbortSignal,
): Promise<Page<Task>> {
  const query = new URLSearchParams({
    page: String(params.page),
    limit: String(TASKS_PAGE_SIZE),
    archive: params.archive,
    sort: params.sort,
    order: params.order,
  })
  if (params.q) query.set('q', params.q)
  if (params.status !== 'all') query.set('status', params.status)
  if (params.assignee !== 'all') query.set('assignee', params.assignee)
  const path = projectId
    ? `${base(workspaceId)}/projects/${encodeURIComponent(projectId)}/tasks`
    : `${base(workspaceId)}/tasks`
  return apiFetchPage<Task>(`${path}?${query.toString()}`, { signal })
}

export function fetchTask(workspaceId: string, taskId: string, signal?: AbortSignal): Promise<Task> {
  return apiFetch<Task>(one(workspaceId, taskId), { signal })
}

// Người có thể được giao việc: thành viên KHÔNG phải viewer. Lấy tối đa 100 thành viên (giới hạn trần của API);
// nhóm lớn hơn sẽ chỉ thấy 100 người đầu trong ô chọn (giới hạn đã biết của MVP).
export async function fetchAssignableMembers(workspaceId: string, signal?: AbortSignal): Promise<Member[]> {
  const page = await apiFetchPage<Member>(`${base(workspaceId)}/members?page=1&limit=100`, { signal })
  return page.data.filter(member => member.role !== 'viewer')
}

export type TaskBody = {
  title: string
  description: string
  status: TaskStatus
  assigneeUserId: string | null
  dueDate: string | null
}

export function createTask(
  workspaceId: string,
  projectId: string,
  body: TaskBody,
  csrfToken: string | undefined,
): Promise<Task> {
  return apiFetch<Task>(`${base(workspaceId)}/projects/${encodeURIComponent(projectId)}/tasks`, {
    method: 'POST',
    body,
    csrfToken,
  })
}

// Mọi thao tác sửa/lưu trữ/khôi phục đều gửi kèm version ĐANG THẤY: server so với version hiện tại, khác thì 409.
export function updateTask(
  workspaceId: string,
  taskId: string,
  body: TaskBody & { version: number },
  csrfToken: string | undefined,
): Promise<Task> {
  return apiFetch<Task>(one(workspaceId, taskId), { method: 'PATCH', body, csrfToken })
}

export function archiveTask(workspaceId: string, taskId: string, version: number, csrfToken: string | undefined) {
  return apiFetch<Task>(`${one(workspaceId, taskId)}/archive`, { method: 'POST', body: { version }, csrfToken })
}

export function restoreTask(workspaceId: string, taskId: string, version: number, csrfToken: string | undefined) {
  return apiFetch<Task>(`${one(workspaceId, taskId)}/restore`, { method: 'POST', body: { version }, csrfToken })
}
