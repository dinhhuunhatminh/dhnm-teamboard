import { useQuery } from '@tanstack/react-query'
import { retryTransient } from '@/lib/api/retry'
import { todayLocal } from '@/features/tasks/labels'
import { fetchSummary, summaryKeys } from './api'

export function useWorkspaceSummary(workspaceId: string) {
  const today = todayLocal()
  return useQuery({
    queryKey: summaryKeys.today(workspaceId, today),
    queryFn: ({ signal }) => fetchSummary(workspaceId, today, signal),
    retry: retryTransient,
  })
}
