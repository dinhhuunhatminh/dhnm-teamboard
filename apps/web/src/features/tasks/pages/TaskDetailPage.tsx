import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { ActivitySection } from '@/features/activity/ActivitySection'
import { AttachmentsSection } from '@/features/attachments/AttachmentsSection'
import { CommentsSection } from '@/features/comments/CommentsSection'
import { EmptyState } from '@/components/feedback/EmptyState'
import { ErrorState } from '@/components/feedback/ErrorState'
import { LoadingState } from '@/components/feedback/LoadingState'
import { Button, buttonVariants } from '@/components/ui/button'
import { ArchivedBadge } from '@/features/workspaces/components/WorkspaceBadges'
import { describeWorkspaceError } from '@/features/workspaces/errorMessages'
import { useWorkspaceDetail } from '@/features/workspaces/hooks'
import { ROLE_LABELS } from '@/features/workspaces/roles'
import type { Workspace } from '@/features/workspaces/api'
import { isApiError } from '@/lib/api/errors'
import { cn } from '@/lib/utils'
import type { Task } from '../api'
import { TaskForm, taskToForm } from '../components/TaskForm'
import { describeTaskError } from '../errorMessages'
import { useArchiveTask, useAssignableMembers, useRestoreTask, useTask, useUpdateTask } from '../hooks'
import { formatDueDate, STATUS_LABELS } from '../labels'
import { canEditTasks } from '../permissions'

export function TaskDetailPage() {
  const { workspaceId = '', taskId = '' } = useParams()
  const workspace = useWorkspaceDetail(workspaceId)
  const task = useTask(workspaceId, taskId)

  if (workspace.isPending || task.isPending) return <LoadingState message="Đang tải công việc…" />

  const notFound = [workspace.error, task.error].some(
    error => isApiError(error, 'NOT_FOUND') || isApiError(error, 'VALIDATION_ERROR'),
  )
  if (notFound && (!workspace.data || !task.data)) {
    return (
      <EmptyState
        title="Không tìm thấy công việc"
        description="Công việc không tồn tại, hoặc bạn không phải là thành viên của nhóm này."
        action={
          <Link to="/workspaces" className={cn(buttonVariants({ variant: 'outline' }))}>
            Về danh sách nhóm
          </Link>
        }
      />
    )
  }

  if (!workspace.data || !task.data) {
    const failed = workspace.isError && !workspace.data ? workspace : task
    return (
      <ErrorState
        title="Không tải được công việc"
        description={failed === workspace ? describeWorkspaceError(failed.error, 'load') : describeTaskError(failed.error, 'load')}
        onRetry={() => {
          void workspace.refetch()
          void task.refetch()
        }}
      />
    )
  }

  return <TaskDetail workspace={workspace.data} task={task.data} />
}

function TaskDetail({ workspace, task }: { workspace: Workspace; task: Task }) {
  const update = useUpdateTask(workspace.id, task.id)
  const archive = useArchiveTask(workspace.id, task.id)
  const restore = useRestoreTask(workspace.id, task.id)
  const [confirmingArchive, setConfirmingArchive] = useState(false)
  // Tăng số này để dựng lại form bằng dữ liệu mới nhất ("Dùng bản mới nhất"). Tự đổi version KHÔNG dựng lại form,
  // để nội dung người dùng đang gõ dở không bị mất khi có xung đột.
  const [formEpoch, setFormEpoch] = useState(0)
  const [conflict, setConflict] = useState(false)

  const editable = canEditTasks(workspace)
  const ownArchived = task.archivedAt !== null
  // Cha (project/nhóm) lưu trữ thì task chỉ xem: backend chặn cả sửa, lưu trữ và khôi phục.
  const parentArchived = workspace.archivedAt !== null || (task.effectiveArchived && !ownArchived)
  const showEdit = editable && !ownArchived && !parentArchived
  const showArchive = showEdit
  const showRestore = editable && ownArchived && !parentArchived
  const members = useAssignableMembers(workspace.id, showEdit)

  return (
    <section className="space-y-8" aria-labelledby="task-heading">
      <div className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <Link
            to={`/workspaces/${workspace.id}/projects/${task.projectId}`}
            className={cn(buttonVariants({ variant: 'outline' }))}
          >
            Về dự án
          </Link>
        </div>
        <p className="text-sm text-muted-foreground">Nhóm {workspace.name} · Dự án {task.projectName}</p>
        <div className="flex flex-wrap items-center gap-3">
          <h1 id="task-heading" className="text-3xl font-semibold tracking-tight">{task.title}</h1>
          <span className="inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium">
            {STATUS_LABELS[task.status]}
          </span>
          {task.effectiveArchived && <ArchivedBadge />}
        </div>
        <p className="break-words text-sm text-muted-foreground">
          {task.assignee ? `Giao cho ${task.assignee.email}` : 'Chưa giao cho ai'}
          {task.dueDate && <> · Hạn {formatDueDate(task.dueDate)}</>}
        </p>
        <p className="text-xs text-muted-foreground">
          Tạo bởi {task.createdBy.email} · Cập nhật {new Date(task.updatedAt).toLocaleString('vi-VN')}
        </p>
        {task.description && <p className="max-w-2xl whitespace-pre-line break-words text-sm">{task.description}</p>}
      </div>

      {workspace.archivedAt && (
        <p role="status" className="rounded-md border bg-muted/50 p-3 text-sm">
          Nhóm này đã được lưu trữ nên không thể chỉnh sửa công việc. Chủ sở hữu có thể khôi phục nhóm.
        </p>
      )}
      {!workspace.archivedAt && parentArchived && (
        <p role="status" className="rounded-md border bg-muted/50 p-3 text-sm">
          Dự án chứa công việc này đã được lưu trữ nên không thể chỉnh sửa. Hãy khôi phục dự án trước.
        </p>
      )}
      {!parentArchived && ownArchived && (
        <p role="status" className="rounded-md border bg-muted/50 p-3 text-sm">
          Công việc này đã được lưu trữ nên không thể chỉnh sửa. Thành viên có quyền chỉnh sửa có thể khôi phục.
        </p>
      )}
      {!editable && !workspace.archivedAt && (
        <p className="text-sm text-muted-foreground">
          Bạn có vai trò “{ROLE_LABELS[workspace.role]}” nên chỉ xem được công việc.
        </p>
      )}

      {showEdit && (
        <section aria-labelledby="edit-task-heading" className="max-w-2xl space-y-3 rounded-lg border p-4">
          <h2 id="edit-task-heading" className="font-medium">Sửa công việc</h2>
          {conflict && (
            <div role="status" className="space-y-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
              <p>
                Công việc vừa thay đổi ở nơi khác. Bản mới nhất: “{task.title}”, {STATUS_LABELS[task.status]}. Nội dung bạn
                đang nhập vẫn còn trong form: bấm “Lưu thay đổi” để ghi đè lên bản mới nhất, hoặc bỏ thay đổi của bạn.
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setConflict(false)
                  setFormEpoch(epoch => epoch + 1)
                }}
              >
                Dùng bản mới nhất
              </Button>
            </div>
          )}
          <TaskForm
            key={formEpoch}
            action="update"
            idPrefix="edit-task"
            submitLabel="Lưu thay đổi"
            pendingLabel="Đang lưu…"
            initial={taskToForm(task)}
            members={members.data ?? []}
            currentAssignee={task.assignee}
            // Version gửi đi là version ĐANG THẤY: server so với version hiện tại, khác thì 409.
            submit={body => update.mutateAsync({ version: task.version, ...body })}
            onSuccess={() => setConflict(false)}
            onError={error => setConflict(isApiError(error, 'VERSION_CONFLICT'))}
          />
        </section>
      )}

      {/* Lỗi sửa mà form đã biến mất (task vừa bị lưu trữ, quyền đổi...) vẫn phải được báo. */}
      {!showEdit && update.isError && (
        <p role="alert" className="max-w-2xl text-sm text-destructive">{describeTaskError(update.error, 'update')}</p>
      )}

      <AttachmentsSection workspace={workspace} task={task} />
      <CommentsSection workspace={workspace} task={task} />
      <ActivitySection workspaceId={workspace.id} taskId={task.id} />

      {showArchive && (
        <section aria-labelledby="archive-task-heading" className="max-w-2xl space-y-3 rounded-lg border p-4">
          <h2 id="archive-task-heading" className="font-medium">Lưu trữ công việc</h2>
          <p className="text-sm text-muted-foreground">
            Công việc được cất đi chứ không bị xóa. Bạn có thể khôi phục bất cứ lúc nào.
          </p>
          {confirmingArchive ? (
            <div className="space-y-3">
              <p className="text-sm font-medium">Lưu trữ công việc “{task.title}”?</p>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="destructive"
                  disabled={archive.isPending}
                  onClick={() => {
                    if (archive.isPending) return
                    archive.mutate(task.version, { onSettled: () => setConfirmingArchive(false) })
                  }}
                >
                  {archive.isPending ? 'Đang lưu trữ…' : 'Xác nhận lưu trữ'}
                </Button>
                <Button type="button" variant="outline" disabled={archive.isPending} onClick={() => setConfirmingArchive(false)}>
                  Hủy
                </Button>
              </div>
            </div>
          ) : (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                archive.reset()
                setConfirmingArchive(true)
              }}
            >
              Lưu trữ công việc
            </Button>
          )}
          {archive.isError && (
            <p role="alert" className="text-sm text-destructive">{describeTaskError(archive.error, 'archive')}</p>
          )}
        </section>
      )}

      {showRestore && (
        <section aria-labelledby="restore-task-heading" className="max-w-2xl space-y-3 rounded-lg border p-4">
          <h2 id="restore-task-heading" className="font-medium">Khôi phục công việc</h2>
          <p className="text-sm text-muted-foreground">Đưa công việc trở lại hoạt động bình thường.</p>
          <Button
            type="button"
            disabled={restore.isPending}
            onClick={() => {
              if (!restore.isPending) restore.mutate(task.version)
            }}
          >
            {restore.isPending ? 'Đang khôi phục…' : 'Khôi phục công việc'}
          </Button>
          {restore.isError && (
            <p role="alert" className="text-sm text-destructive">{describeTaskError(restore.error, 'restore')}</p>
          )}
        </section>
      )}
    </section>
  )
}
