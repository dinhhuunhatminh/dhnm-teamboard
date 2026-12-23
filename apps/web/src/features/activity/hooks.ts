import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { retryTransient } from '@/lib/api/retry'
import { activityKeys, fetchTaskActivity, fetchWorkspaceActivity } from './api'

export function useTaskActivity(workspaceId: string, taskId: string, page: number) {
  return useQuery({
    queryKey: activityKeys.task(workspaceId, taskId, page),
    queryFn: ({ signal }) => fetchTaskActivity(workspaceId, taskId, page, signal),
    placeholderData: keepPreviousData,
    retry: retryTransient,
  })
}

export function useWorkspaceActivity(workspaceId: string) {
  return useQuery({
    queryKey: activityKeys.feed(workspaceId),
    queryFn: ({ signal }) => fetchWorkspaceActivity(workspaceId, signal),
    retry: retryTransient,
  })
}
