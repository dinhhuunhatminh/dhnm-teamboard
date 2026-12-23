import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { csrfTokenOf } from '@/features/workspaces/hooks'
import { retryTransient } from '@/lib/api/retry'
import {
  fetchNotifications,
  fetchUnreadCount,
  markAllNotificationsRead,
  markNotificationRead,
  notificationKeys,
  type NotificationFilter,
} from './api'

// Số chưa đọc ở chuông: hỏi lại mỗi 30 giây và mỗi khi quay lại tab (chưa có kênh đẩy thời gian thực).
export const UNREAD_POLL_MS = 30_000

export function useUnreadCount(enabled = true) {
  return useQuery({
    queryKey: notificationKeys.unread,
    queryFn: ({ signal }) => fetchUnreadCount(signal),
    enabled,
    refetchInterval: UNREAD_POLL_MS,
    retry: retryTransient,
  })
}

export function useNotifications(filter: NotificationFilter, page: number) {
  return useQuery({
    queryKey: notificationKeys.list(filter, page),
    queryFn: ({ signal }) => fetchNotifications(filter, page, signal),
    placeholderData: keepPreviousData,
    retry: retryTransient,
  })
}

export function useMarkRead() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => markNotificationRead(id, csrfTokenOf(queryClient)),
    onSettled: () => void queryClient.invalidateQueries({ queryKey: notificationKeys.all }),
  })
}

export function useMarkAllRead() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => markAllNotificationsRead(csrfTokenOf(queryClient)),
    onSettled: () => void queryClient.invalidateQueries({ queryKey: notificationKeys.all }),
  })
}
