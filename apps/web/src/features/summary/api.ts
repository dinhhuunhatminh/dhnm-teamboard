import type { WorkspaceSummary } from '@teamboard/contracts'
import { apiFetch } from '@/lib/api/client'
import { taskKeys } from '@/features/tasks/api'

export type { WorkspaceSummary }

// Nằm dưới khóa task của nhóm: đổi việc, dự án, thành viên, lưu trữ đều làm mới bảng tổng quan.
export const summaryKeys = {
  all: (workspaceId: string) => [...taskKeys.all(workspaceId), 'summary'] as const,
  today: (workspaceId: string, today: string) => [...summaryKeys.all(workspaceId), today] as const,
}

// today = ngày lịch theo giờ máy người dùng (YYYY-MM-DD): máy chủ không đoán múi giờ của người xem.
export function fetchSummary(workspaceId: string, today: string, signal?: AbortSignal): Promise<WorkspaceSummary> {
  return apiFetch<WorkspaceSummary>(`/workspaces/${encodeURIComponent(workspaceId)}/summary?today=${encodeURIComponent(today)}`, { signal })
}
