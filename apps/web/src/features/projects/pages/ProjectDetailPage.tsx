import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { EmptyState } from '@/components/feedback/EmptyState'
import { ErrorState } from '@/components/feedback/ErrorState'
import { LoadingState } from '@/components/feedback/LoadingState'
import { Button, buttonVariants } from '@/components/ui/button'
import { TasksSection } from '@/features/tasks/TasksSection'
import { ArchivedBadge } from '@/features/workspaces/components/WorkspaceBadges'
import { describeWorkspaceError } from '@/features/workspaces/errorMessages'
import { useWorkspaceDetail } from '@/features/workspaces/hooks'
import { ROLE_LABELS } from '@/features/workspaces/roles'
import { isApiError } from '@/lib/api/errors'
import { cn } from '@/lib/utils'
import type { Workspace } from '@/features/workspaces/api'
import type { Project } from '../api'
import { ProjectForm } from '../components/ProjectForm'
import { describeProjectError } from '../errorMessages'
import { useArchiveProject, useProject, useRestoreProject, useUpdateProject } from '../hooks'
import { canManageProjects } from '../permissions'

export function ProjectDetailPage() {
  const { workspaceId = '', projectId = '' } = useParams()
  const workspace = useWorkspaceDetail(workspaceId)
  const project = useProject(workspaceId, projectId)

  const backLink = (
    <Link to={`/workspaces/${workspaceId}`} className={cn(buttonVariants({ variant: 'outline' }))}>
      Về nhóm
    </Link>
  )

  if (workspace.isPending || project.isPending) return <LoadingState message="Đang tải dự án…" />

  const notFound = [workspace.error, project.error].some(
    error => isApiError(error, 'NOT_FOUND') || isApiError(error, 'VALIDATION_ERROR'),
  )
  if (notFound && (!workspace.data || !project.data)) {
    return (
      <EmptyState
        title="Không tìm thấy dự án"
        description="Dự án không tồn tại, hoặc bạn không phải là thành viên của nhóm này."
        action={
          <Link to="/workspaces" className={cn(buttonVariants({ variant: 'outline' }))}>
            Về danh sách nhóm
          </Link>
        }
      />
    )
  }

  if (!workspace.data || !project.data) {
    const failed = workspace.isError && !workspace.data ? workspace : project
    return (
      <ErrorState
        title="Không tải được dự án"
        description={
          failed === workspace ? describeWorkspaceError(failed.error, 'load') : describeProjectError(failed.error, 'load')
        }
        onRetry={() => {
          void workspace.refetch()
          void project.refetch()
        }}
      />
    )
  }

  return <ProjectDetail workspace={workspace.data} project={project.data} backLink={backLink} />
}

function ProjectDetail({
  workspace,
  project,
  backLink,
}: {
  workspace: Workspace
  project: Project
  backLink: React.ReactNode
}) {
  const update = useUpdateProject(workspace.id, project.id)
  const archive = useArchiveProject(workspace.id, project.id)
  const restore = useRestoreProject(workspace.id, project.id)
  const [confirmingArchive, setConfirmingArchive] = useState(false)
  // Tăng số này để dựng lại form bằng dữ liệu mới nhất ("Dùng bản mới nhất"). Tự đổi version KHÔNG dựng lại form,
  // để nội dung người dùng đang gõ dở không bị mất khi có xung đột.
  const [formEpoch, setFormEpoch] = useState(0)
  const [conflict, setConflict] = useState(false)

  const manage = canManageProjects(workspace)
  const ownArchived = project.archivedAt !== null
  const showEdit = manage && !ownArchived
  const showArchive = manage && !ownArchived
  const showRestore = manage && ownArchived

  return (
    <section className="space-y-8" aria-labelledby="project-heading">
      <div className="space-y-3">
        <div className="flex flex-wrap gap-2">{backLink}</div>
        <p className="text-sm text-muted-foreground">Nhóm {workspace.name}</p>
        <div className="flex flex-wrap items-center gap-3">
          <h1 id="project-heading" className="text-3xl font-semibold tracking-tight">{project.name}</h1>
          {project.effectiveArchived && <ArchivedBadge />}
        </div>
        <p className="text-xs text-muted-foreground">
          Tạo bởi {project.createdBy.email} · Cập nhật {new Date(project.updatedAt).toLocaleString('vi-VN')}
        </p>
        {project.description && <p className="max-w-2xl whitespace-pre-line text-sm">{project.description}</p>}
      </div>

      {workspace.archivedAt && (
        <p role="status" className="rounded-md border bg-muted/50 p-3 text-sm">
          Nhóm này đã được lưu trữ nên không thể chỉnh sửa dự án. Chủ sở hữu có thể khôi phục nhóm.
        </p>
      )}
      {!workspace.archivedAt && ownArchived && (
        <p role="status" className="rounded-md border bg-muted/50 p-3 text-sm">
          Dự án này đã được lưu trữ nên không thể chỉnh sửa. Chủ sở hữu hoặc quản trị viên có thể khôi phục.
        </p>
      )}
      {!manage && !workspace.archivedAt && (
        <p className="text-sm text-muted-foreground">
          Bạn có vai trò “{ROLE_LABELS[workspace.role]}” nên chỉ xem được dự án.
        </p>
      )}

      <TasksSection workspace={workspace} project={project} />

      {showEdit && (
        <section aria-labelledby="edit-project-heading" className="max-w-xl space-y-3 rounded-lg border p-4">
          <h2 id="edit-project-heading" className="font-medium">Sửa dự án</h2>
          {conflict && (
            <div role="status" className="space-y-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
              <p>
                Người khác vừa sửa dự án này. Bản mới nhất: tên “{project.name}”. Nội dung bạn đang nhập vẫn còn trong
                form: bấm “Lưu thay đổi” để ghi đè lên bản mới nhất, hoặc bỏ thay đổi của bạn.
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
          <ProjectForm
            key={formEpoch}
            action="update"
            idPrefix="edit-project"
            submitLabel="Lưu thay đổi"
            pendingLabel="Đang lưu…"
            initial={{ name: project.name, description: project.description }}
            // Version gửi đi là version ĐANG THẤY: server so với version hiện tại, khác thì 409.
            submit={values => update.mutateAsync({ version: project.version, ...values })}
            onSuccess={() => setConflict(false)}
            onError={error => setConflict(isApiError(error, 'VERSION_CONFLICT'))}
          />
        </section>
      )}

      {/* Lỗi sửa mà form đã biến mất (dự án vừa bị lưu trữ, quyền đổi...) vẫn phải được báo, không để người dùng không biết vì sao. */}
      {!showEdit && update.isError && (
        <p role="alert" className="max-w-xl text-sm text-destructive">{describeProjectError(update.error, 'update')}</p>
      )}

      {showArchive && (
        <section aria-labelledby="archive-project-heading" className="max-w-xl space-y-3 rounded-lg border p-4">
          <h2 id="archive-project-heading" className="font-medium">Lưu trữ dự án</h2>
          <p className="text-sm text-muted-foreground">
            Dự án được cất đi chứ không bị xóa. Bạn có thể khôi phục bất cứ lúc nào.
          </p>
          {confirmingArchive ? (
            <div className="space-y-3">
              <p className="text-sm font-medium">Lưu trữ dự án “{project.name}”?</p>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="destructive"
                  disabled={archive.isPending}
                  onClick={() => {
                    if (archive.isPending) return
                    archive.mutate(project.version, { onSettled: () => setConfirmingArchive(false) })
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
              Lưu trữ dự án
            </Button>
          )}
          {archive.isError && (
            <p role="alert" className="text-sm text-destructive">{describeProjectError(archive.error, 'archive')}</p>
          )}
        </section>
      )}

      {showRestore && (
        <section aria-labelledby="restore-project-heading" className="max-w-xl space-y-3 rounded-lg border p-4">
          <h2 id="restore-project-heading" className="font-medium">Khôi phục dự án</h2>
          <p className="text-sm text-muted-foreground">Đưa dự án trở lại hoạt động bình thường.</p>
          <Button
            type="button"
            disabled={restore.isPending}
            onClick={() => {
              if (!restore.isPending) restore.mutate(project.version)
            }}
          >
            {restore.isPending ? 'Đang khôi phục…' : 'Khôi phục dự án'}
          </Button>
          {restore.isError && (
            <p role="alert" className="text-sm text-destructive">{describeProjectError(restore.error, 'restore')}</p>
          )}
        </section>
      )}
    </section>
  )
}
