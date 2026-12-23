import type { ActivityItem, Page } from '@teamboard/contracts'
import { apiFetchPage } from '@/lib/api/client'
import { taskKeys } from '@/features/tasks/api'

export type { ActivityItem }

export const ACTIVITY_PAGE_SIZE = 20
export const FEED_PAGE_SIZE = 10

// Nằm dưới khóa task của nhóm: mọi làm mới theo nhóm (đổi thành viên, lưu trữ...) cũng làm mới nhật ký.
export const activityKeys = {
  all: (workspaceId: string) => [...taskKeys.all(workspaceId), 'activity'] as const,
  task: (workspaceId: string, taskId: string, page: number) =>
    [...activityKeys.all(workspaceId), 'task', taskId, page] as const,
  feed: (workspaceId: string) => [...activityKeys.all(workspaceId), 'feed'] as const,
}

export function fetchTaskActivity(workspaceId: string, taskId: string, page: number, signal?: AbortSignal): Promise<Page<ActivityItem>> {
  return apiFetchPage<ActivityItem>(
    `/workspaces/${encodeURIComponent(workspaceId)}/tasks/${encodeURIComponent(taskId)}/activity?page=${page}&limit=${ACTIVITY_PAGE_SIZE}`,
    { signal },
  )
}

export function fetchWorkspaceActivity(workspaceId: string, signal?: AbortSignal): Promise<Page<ActivityItem>> {
  return apiFetchPage<ActivityItem>(`/workspaces/${encodeURIComponent(workspaceId)}/activity?page=1&limit=${FEED_PAGE_SIZE}`, { signal })
}
