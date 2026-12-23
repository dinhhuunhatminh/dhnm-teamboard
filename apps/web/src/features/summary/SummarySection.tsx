import { Link } from 'react-router'
import { ErrorState } from '@/components/feedback/ErrorState'
import { LoadingState } from '@/components/feedback/LoadingState'
import { isApiError } from '@/lib/api/errors'
import { useWorkspaceSummary } from './hooks'

function Stat({ label, value, tone }: { label: string; value: number; tone?: 'warn' }) {
  return (
    <div className="rounded-lg border p-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={tone === 'warn' && value > 0 ? 'text-2xl font-semibold text-destructive' : 'text-2xl font-semibold'}>{value}</dd>
    </div>
  )
}

// Tổng quan nhanh của nhóm, ở đầu trang chi tiết nhóm. Chỉ đếm việc đang hoạt động.
export function SummarySection({ workspaceId }: { workspaceId: string }) {
  const summary = useWorkspaceSummary(workspaceId)
  return (
    <section aria-labelledby="summary-heading" className="max-w-2xl space-y-3">
      <h2 id="summary-heading" className="text-lg font-medium">Tổng quan</h2>
      {summary.isPending ? (
        <LoadingState message="Đang tải tổng quan…" />
      ) : summary.isError && !summary.data ? (
        <ErrorState
          title="Không tải được tổng quan"
          description={
            isApiError(summary.error, 'NOT_FOUND') || isApiError(summary.error, 'FORBIDDEN')
              ? 'Không xem được tổng quan (bạn có thể không còn là thành viên của nhóm).'
              : 'Không tải được tổng quan. Hãy thử lại sau.'
          }
          onRetry={() => void summary.refetch()}
        />
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label="Số công việc theo trạng thái">
            <Stat label="Cần làm" value={summary.data!.tasks.todo} />
            <Stat label="Đang làm" value={summary.data!.tasks.inProgress} />
            <Stat label="Hoàn thành" value={summary.data!.tasks.done} />
            <Stat label="Dự án" value={summary.data!.projects} />
            <Stat label="Quá hạn" value={summary.data!.overdue} tone="warn" />
            <Stat label="Chưa giao" value={summary.data!.unassigned} />
            <Stat label="Việc của tôi (đang mở)" value={summary.data!.mine.open} />
            <Stat label="Của tôi, quá hạn" value={summary.data!.mine.overdue} tone="warn" />
          </dl>
          <p className="text-sm">
            <Link className="underline underline-offset-4" to={`/workspaces/${workspaceId}/my-tasks`}>Xem việc của tôi</Link>
          </p>
        </>
      )}
    </section>
  )
}
