import type { AppNotification, Page } from '@teamboard/contracts'
import { apiFetch, apiFetchPage } from '@/lib/api/client'

export type { AppNotification }

export const NOTIFICATIONS_PAGE_SIZE = 20
export type NotificationFilter = 'all' | 'unread'

// Khóa 'notifications' khác 'auth' nên đăng xuất xóa sạch (resetPrivateState).
export const notificationKeys = {
  all: ['notifications'] as const,
  list: (filter: NotificationFilter, page: number) => [...notificationKeys.all, 'list', filter, page] as const,
  unread: [...['notifications'], 'unread-count'] as const,
}

export function fetchNotifications(filter: NotificationFilter, page: number, signal?: AbortSignal): Promise<Page<AppNotification>> {
  return apiFetchPage<AppNotification>(
    `/notifications?page=${page}&limit=${NOTIFICATIONS_PAGE_SIZE}&status=${filter}`,
    { signal },
  )
}

export async function fetchUnreadCount(signal?: AbortSignal): Promise<number> {
  return (await apiFetch<{ count: number }>('/notifications/unread-count', { signal })).count
}

export function markNotificationRead(id: string, csrfToken: string | undefined): Promise<void> {
  return apiFetch(`/notifications/${encodeURIComponent(id)}/read`, { method: 'POST', body: {}, csrfToken })
}

export function markAllNotificationsRead(csrfToken: string | undefined): Promise<void> {
  return apiFetch('/notifications/read-all', { method: 'POST', body: {}, csrfToken })
}
