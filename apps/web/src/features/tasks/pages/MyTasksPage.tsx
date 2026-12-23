import { Link, useParams } from 'react-router'
import { EmptyState } from '@/components/feedback/EmptyState'
import { ErrorState } from '@/components/feedback/ErrorState'
import { LoadingState } from '@/components/feedback/LoadingState'
import { buttonVariants } from '@/components/ui/button'
import { describeWorkspaceError } from '@/features/workspaces/errorMessages'
import { useWorkspaceDetail } from '@/features/workspaces/hooks'
import { isApiError } from '@/lib/api/errors'
import { cn } from '@/lib/utils'
import { TaskList } from '../TaskList'

// "Việc của tôi": công việc được giao cho người đang đăng nhập, gom từ mọi dự án trong nhóm.
export function MyTasksPage() {
  const { workspaceId = '' } = useParams()
  const workspace = useWorkspaceDetail(workspaceId)

  if (workspace.isPending) return <LoadingState message="Đang tải…" />

  if (workspace.isError && !workspace.data) {
    if (isApiError(workspace.error, 'NOT_FOUND') || isApiError(workspace.error, 'VALIDATION_ERROR')) {
      return (
        <EmptyState
          title="Không tìm thấy nhóm"
          description="Nhóm không tồn tại, hoặc bạn không phải là thành viên của nhóm này."
          action={
            <Link to="/workspaces" className={cn(buttonVariants({ variant: 'outline' }))}>
              Về danh sách nhóm
            </Link>
          }
        />
      )
    }
    return (
      <ErrorState
        title="Không tải được nhóm"
        description={describeWorkspaceError(workspace.error, 'load')}
        onRetry={() => void workspace.refetch()}
      />
    )
  }

  return (
    <section className="space-y-6" aria-labelledby="my-tasks-heading">
      <div className="space-y-3">
        <Link to={`/workspaces/${workspaceId}`} className={cn(buttonVariants({ variant: 'outline' }))}>
          Về nhóm
        </Link>
        <p className="text-sm text-muted-foreground">Nhóm {workspace.data!.name}</p>
        <h1 id="my-tasks-heading" className="text-3xl font-semibold tracking-tight">Việc của tôi</h1>
      </div>
      <TaskList
        workspaceId={workspaceId}
        lockedAssignee="me"
        idPrefix="my-tasks"
        emptyHint="Chưa có công việc nào được giao cho bạn."
      />
    </section>
  )
}
