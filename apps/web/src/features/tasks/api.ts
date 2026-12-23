import type { Member, Page, Task, TaskStatus } from '@teamboard/contracts'
import { apiFetch, apiFetchPage } from '@/lib/api/client'

export type { Task, TaskStatus }

export type ArchiveFilter = 'active' | 'archived' | 'all'
export type TaskSort = 'createdAt' | 'updatedAt' | 'title' | 'dueDate' | 'position'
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
  // Ba cột Kanban của một dự án; nằm dưới khóa task của nhóm nên các làm mới theo nhóm cũng chạm tới bảng.
  boards: (workspaceId: string) => [...taskKeys.all(workspaceId), 'board'] as const,
  board: (workspaceId: string, projectId: string) => [...taskKeys.all(workspaceId), 'board', projectId] as const,
  column: (workspaceId: string, projectId: string, status: TaskStatus) =>
    [...taskKeys.board(workspaceId, projectId), status] as const,
}

const base = (workspaceId: string) => `/workspaces/${encodeURIComponent(workspaceId)}`
const one = (workspaceId: string, taskId: string) => `${base(workspaceId)}/tasks/${encodeURIComponent(taskId)}`

export function fetchTasks(
  workspaceId: string,
  projectId: string | undefined,
  params: TaskListParams,
  signal?: AbortSignal,
  limit: number = TASKS_PAGE_SIZE,
): Promise<Page<Task>> {
  const query = new URLSearchParams({
    page: String(params.page),
    limit: String(limit),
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

// Cột Kanban: tối đa BOARD_COLUMN_LIMIT thẻ đang hoạt động theo thứ tự cột (position tăng dần).
export const BOARD_COLUMN_LIMIT = 100
export const TASK_STATUSES_ORDER = ['todo', 'in_progress', 'done'] as const

export function fetchBoardColumn(workspaceId: string, projectId: string, status: TaskStatus, signal?: AbortSignal) {
  const params: TaskListParams = { ...DEFAULT_TASK_PARAMS, status, sort: 'position', order: 'asc' }
  return fetchTasks(workspaceId, projectId, params, signal, BOARD_COLUMN_LIMIT)
}

// Kéo thả: chuyển thẻ sang cột `status`, đặt ngay sau thẻ afterTaskId (null = đầu cột). Gửi version đang thấy.
export function moveTask(
  workspaceId: string,
  taskId: string,
  body: { version: number; status: TaskStatus; afterTaskId: string | null },
  csrfToken: string | undefined,
): Promise<Task> {
  return apiFetch<Task>(`${one(workspaceId, taskId)}/move`, { method: 'POST', body, csrfToken })
}
