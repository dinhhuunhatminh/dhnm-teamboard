import { useState } from 'react'
import { Link } from 'react-router'
import { ErrorState } from '@/components/feedback/ErrorState'
import { LoadingState } from '@/components/feedback/LoadingState'
import { Button } from '@/components/ui/button'
import { isApiError } from '@/lib/api/errors'
import type { ActivityItem } from './api'
import { describeActivity } from './describe'
import { useTaskActivity, useWorkspaceActivity } from './hooks'

function describeLoadError(error: unknown): string {
  if (isApiError(error, 'FORBIDDEN') || isApiError(error, 'NOT_FOUND')) {
    return 'Không xem được lịch sử (bạn có thể không còn là thành viên của nhóm).'
  }
  return 'Không tải được lịch sử hoạt động. Hãy thử lại sau.'
}

function ActivityRow({ item, showTask, workspaceId }: { item: ActivityItem; showTask?: boolean; workspaceId: string }) {
  return (
    <li className="space-y-0.5 p-3 text-sm">
      <p>
        <span className="font-medium">{item.actor.email}</span> {describeActivity(item)}
        {showTask && (
          <>
            {' · '}
            <Link className="underline underline-offset-4" to={`/workspaces/${workspaceId}/tasks/${item.taskId}`}>
              {item.taskTitle}
            </Link>
          </>
        )}
      </p>
      <p className="text-xs text-muted-foreground">{new Date(item.createdAt).toLocaleString('vi-VN')}</p>
    </li>
  )
}

// Lịch sử của một công việc (có phân trang), ở trang chi tiết công việc.
export function ActivitySection({ workspaceId, taskId }: { workspaceId: string; taskId: string }) {
  const [page, setPage] = useState(1)
  const activity = useTaskActivity(workspaceId, taskId, page)
  const meta = activity.data?.meta

  return (
    <section aria-labelledby="activity-heading" className="max-w-2xl space-y-4">
      <h2 id="activity-heading" className="text-lg font-medium">Lịch sử hoạt động</h2>
      {activity.isPending ? (
        <LoadingState message="Đang tải lịch sử…" />
      ) : activity.isError && !activity.data ? (
        <ErrorState title="Không tải được lịch sử" description={describeLoadError(activity.error)} onRetry={() => void activity.refetch()} />
      ) : activity.data!.data.length === 0 ? (
        <p className="text-sm text-muted-foreground">Chưa có hoạt động nào.</p>
      ) : (
        <ul className="divide-y rounded-lg border" aria-label="Lịch sử hoạt động của công việc">
          {activity.data!.data.map(item => (
            <ActivityRow key={item.id} item={item} workspaceId={workspaceId} />
          ))}
        </ul>
      )}
      {meta && meta.totalPages > 1 && (
        <nav aria-label="Phân trang lịch sử" className="flex items-center justify-between gap-3">
          <Button type="button" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Trang trước</Button>
          <span className="text-sm text-muted-foreground">Trang {meta.page} / {meta.totalPages}</span>
          <Button type="button" variant="outline" disabled={page >= meta.totalPages} onClick={() => setPage(page + 1)}>Trang sau</Button>
        </nav>
      )}
    </section>
  )
}

// 10 hoạt động gần nhất của cả nhóm, ở trang chi tiết nhóm.
export function WorkspaceActivity({ workspaceId }: { workspaceId: string }) {
  const feed = useWorkspaceActivity(workspaceId)
  return (
    <section aria-labelledby="feed-heading" className="max-w-2xl space-y-4">
      <h2 id="feed-heading" className="text-lg font-medium">Hoạt động gần đây</h2>
      {feed.isPending ? (
        <LoadingState message="Đang tải hoạt động…" />
      ) : feed.isError && !feed.data ? (
        <ErrorState title="Không tải được hoạt động" description={describeLoadError(feed.error)} onRetry={() => void feed.refetch()} />
      ) : feed.data!.data.length === 0 ? (
        <p className="text-sm text-muted-foreground">Chưa có hoạt động nào trong nhóm.</p>
      ) : (
        <ul className="divide-y rounded-lg border" aria-label="Hoạt động gần đây của nhóm">
          {feed.data!.data.map(item => (
            <ActivityRow key={item.id} item={item} showTask workspaceId={workspaceId} />
          ))}
        </ul>
      )}
    </section>
  )
}
