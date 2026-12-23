import { useState } from 'react'
import { Link } from 'react-router'
import { EmptyState } from '@/components/feedback/EmptyState'
import { ErrorState } from '@/components/feedback/ErrorState'
import { LoadingState } from '@/components/feedback/LoadingState'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { isApiError, NetworkError, TimeoutError } from '@/lib/api/errors'
import { cn } from '@/lib/utils'
import type { AppNotification, NotificationFilter } from './api'
import { useMarkAllRead, useMarkRead, useNotifications } from './hooks'

const SELECT_CLASS =
  'h-9 rounded-md border border-input bg-transparent px-3 text-sm shadow-xs focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none dark:bg-input/30'

function describe(notification: AppNotification): string {
  const who = notification.actor.email
  return notification.type === 'task_assigned'
    ? `${who} đã giao cho bạn công việc “${notification.taskTitle}”`
    : `${who} đã bình luận về công việc “${notification.taskTitle}”`
}

function describeLoadError(error: unknown): string {
  if (error instanceof NetworkError) return 'Không kết nối được máy chủ. Hãy kiểm tra mạng rồi thử lại.'
  if (error instanceof TimeoutError) return 'Máy chủ phản hồi quá lâu. Hãy thử lại sau ít phút.'
  if (isApiError(error, 'RATE_LIMITED')) return 'Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút.'
  return 'Máy chủ đang gặp sự cố. Vui lòng thử lại sau.'
}

export function NotificationsPage() {
  const [filter, setFilter] = useState<NotificationFilter>('all')
  const [page, setPage] = useState(1)
  const notifications = useNotifications(filter, page)
  const markRead = useMarkRead()
  const markAll = useMarkAllRead()
  const meta = notifications.data?.meta

  return (
    <section className="space-y-6" aria-labelledby="notifications-heading">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 id="notifications-heading" className="text-3xl font-semibold tracking-tight">Thông báo</h1>
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-2">
            <Label htmlFor="notification-filter">Hiển thị</Label>
            <select
              id="notification-filter"
              className={SELECT_CLASS}
              value={filter}
              onChange={event => {
                setFilter(event.target.value as NotificationFilter)
                setPage(1)
              }}
            >
              <option value="all">Tất cả</option>
              <option value="unread">Chưa đọc</option>
            </select>
          </div>
          <Button type="button" variant="outline" disabled={markAll.isPending} onClick={() => markAll.mutate()}>
            {markAll.isPending ? 'Đang đánh dấu…' : 'Đánh dấu tất cả đã đọc'}
          </Button>
        </div>
      </div>

      {(markAll.isError || markRead.isError) && (
        <p role="alert" className="text-sm text-destructive">Không đánh dấu đã đọc được. Hãy thử lại.</p>
      )}

      {notifications.isPending ? (
        <LoadingState message="Đang tải thông báo…" />
      ) : notifications.isError && !notifications.data ? (
        <ErrorState
          title="Không tải được thông báo"
          description={describeLoadError(notifications.error)}
          onRetry={() => void notifications.refetch()}
        />
      ) : notifications.data!.data.length === 0 ? (
        <EmptyState
          title={filter === 'unread' ? 'Không có thông báo chưa đọc' : 'Chưa có thông báo nào'}
          description="Khi có người giao việc hoặc bình luận về công việc của bạn, thông báo sẽ hiện ở đây."
        />
      ) : (
        <ul className="divide-y rounded-lg border" aria-label="Danh sách thông báo">
          {notifications.data!.data.map(notification => (
            <li key={notification.id} className={cn('p-4', notification.readAt === null && 'bg-muted/40')}>
              <Link
                to={`/workspaces/${notification.workspaceId}/tasks/${notification.taskId}`}
                className="block space-y-1 underline-offset-4 hover:underline"
                onClick={() => {
                  // Mở công việc là đã đọc; không chờ kết quả để không làm chậm việc chuyển trang.
                  if (notification.readAt === null) markRead.mutate(notification.id)
                }}
              >
                <span className={cn('block break-words text-sm', notification.readAt === null && 'font-semibold')}>
                  {notification.readAt === null && <span className="sr-only">Chưa đọc: </span>}
                  {describe(notification)}
                </span>
                <span className="block text-xs text-muted-foreground">
                  Dự án {notification.projectName} · {new Date(notification.createdAt).toLocaleString('vi-VN')}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {meta && meta.totalPages > 1 && (
        <nav aria-label="Phân trang thông báo" className="flex items-center justify-between gap-3">
          <Button type="button" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Trang trước</Button>
          <span className="text-sm text-muted-foreground">Trang {meta.page} / {meta.totalPages}</span>
          <Button type="button" variant="outline" disabled={page >= meta.totalPages} onClick={() => setPage(page + 1)}>Trang sau</Button>
        </nav>
      )}
    </section>
  )
}
