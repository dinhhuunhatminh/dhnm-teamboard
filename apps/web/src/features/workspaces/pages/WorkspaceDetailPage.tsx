import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { EmptyState } from '@/components/feedback/EmptyState'
import { ErrorState } from '@/components/feedback/ErrorState'
import { LoadingState } from '@/components/feedback/LoadingState'
import { Button, buttonVariants } from '@/components/ui/button'
import { isApiError } from '@/lib/api/errors'
import { cn } from '@/lib/utils'
import type { Workspace } from '../api'
import { ArchivedBadge, RoleBadge } from '../components/WorkspaceBadges'
import { WorkspaceNameForm } from '../components/WorkspaceNameForm'
import { describeWorkspaceError } from '../errorMessages'
import { SummarySection } from '@/features/summary/SummarySection'
import { WorkspaceActivity } from '@/features/activity/ActivitySection'
import { InvitationsSection, canManageInvitations } from '@/features/invitations/InvitationsSection'
import { ProjectsSection } from '@/features/projects/ProjectsSection'
import { MembersSection } from '../members/MembersSection'
import {
  useArchiveWorkspace,
  useRenameWorkspace,
  useRestoreWorkspace,
  useWorkspaceDetail,
} from '../hooks'
import { canArchive, canRename, canRestore, ROLE_LABELS } from '../roles'

export function WorkspaceDetailPage() {
  const { workspaceId = '' } = useParams()
  const detail = useWorkspaceDetail(workspaceId)

  const backLink = (
    <Link to="/workspaces" className={cn(buttonVariants({ variant: 'outline' }))}>
      Về danh sách nhóm
    </Link>
  )

  if (detail.isPending) return <LoadingState message="Đang tải thông tin nhóm…" />

  if (detail.isError && !detail.data) {
    // Không có quyền xem và nhóm không tồn tại cho cùng một 404 từ server: giao diện cũng nói chung một câu.
    if (isApiError(detail.error, 'NOT_FOUND') || isApiError(detail.error, 'VALIDATION_ERROR')) {
      return (
        <EmptyState
          title="Không tìm thấy nhóm"
          description="Nhóm không tồn tại, hoặc bạn không phải là thành viên của nhóm này."
          action={backLink}
        />
      )
    }
    return (
      <ErrorState
        title="Không tải được thông tin nhóm"
        description={describeWorkspaceError(detail.error, 'load')}
        onRetry={() => void detail.refetch()}
      />
    )
  }

  return <WorkspaceDetail workspace={detail.data!} backLink={backLink} />
}

function WorkspaceDetail({ workspace, backLink }: { workspace: Workspace; backLink: React.ReactNode }) {
  const rename = useRenameWorkspace(workspace.id)
  const archive = useArchiveWorkspace(workspace.id)
  const restore = useRestoreWorkspace(workspace.id)
  const [confirmingArchive, setConfirmingArchive] = useState(false)

  const showRename = canRename(workspace)
  const showArchive = canArchive(workspace)
  const showRestore = canRestore(workspace)
  const readOnly = !showRename && !showArchive && !showRestore

  return (
    <section className="space-y-8" aria-labelledby="workspace-heading">
      <div className="space-y-3">
        <div>{backLink}</div>
        <div className="flex flex-wrap items-center gap-3">
          <h1 id="workspace-heading" className="text-3xl font-semibold tracking-tight">{workspace.name}</h1>
          {workspace.archivedAt && <ArchivedBadge />}
          <RoleBadge role={workspace.role} />
        </div>
      </div>

      {workspace.archivedAt && (
        <p role="status" className="rounded-md border bg-muted/50 p-3 text-sm">
          Nhóm này đã được lưu trữ nên không thể chỉnh sửa. Chủ sở hữu có thể khôi phục nhóm.
        </p>
      )}

      {readOnly && !workspace.archivedAt && (
        <p className="text-sm text-muted-foreground">
          Bạn có vai trò “{ROLE_LABELS[workspace.role]}” nên chỉ xem được thông tin nhóm.
        </p>
      )}

      {showRename && (
        <section aria-labelledby="rename-heading" className="max-w-md space-y-3 rounded-lg border p-4">
          <h2 id="rename-heading" className="font-medium">Đổi tên nhóm</h2>
          <WorkspaceNameForm
            action="rename"
            idPrefix="rename"
            submitLabel="Lưu tên mới"
            pendingLabel="Đang lưu…"
            initialName={workspace.name}
            submit={name => rename.mutateAsync(name)}
          />
        </section>
      )}

      {showArchive && (
        <section aria-labelledby="archive-heading" className="max-w-md space-y-3 rounded-lg border p-4">
          <h2 id="archive-heading" className="font-medium">Lưu trữ nhóm</h2>
          <p className="text-sm text-muted-foreground">
            Nhóm được cất đi chứ không bị xóa. Trong lúc lưu trữ, không ai chỉnh sửa được nhóm; bạn có thể khôi phục bất cứ lúc nào.
          </p>
          {confirmingArchive ? (
            <div className="space-y-3">
              <p className="text-sm font-medium">Lưu trữ nhóm “{workspace.name}”?</p>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="destructive"
                  disabled={archive.isPending}
                  onClick={() => {
                    if (archive.isPending) return
                    archive.mutate(undefined, { onSettled: () => setConfirmingArchive(false) })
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
              Lưu trữ nhóm
            </Button>
          )}
          {archive.isError && (
            <p role="alert" className="text-sm text-destructive">
              {describeWorkspaceError(archive.error, 'archive')}
            </p>
          )}
        </section>
      )}

      {showRestore && (
        <section aria-labelledby="restore-heading" className="max-w-md space-y-3 rounded-lg border p-4">
          <h2 id="restore-heading" className="font-medium">Khôi phục nhóm</h2>
          <p className="text-sm text-muted-foreground">Đưa nhóm trở lại hoạt động bình thường.</p>
          <Button
            type="button"
            disabled={restore.isPending}
            onClick={() => {
              if (!restore.isPending) restore.mutate()
            }}
          >
            {restore.isPending ? 'Đang khôi phục…' : 'Khôi phục nhóm'}
          </Button>
          {restore.isError && (
            <p role="alert" className="text-sm text-destructive">
              {describeWorkspaceError(restore.error, 'restore')}
            </p>
          )}
        </section>
      )}

      <div>
        <Link to={`/workspaces/${workspace.id}/my-tasks`} className={cn(buttonVariants({ variant: 'outline' }))}>
          Việc của tôi
        </Link>
      </div>

      <SummarySection workspaceId={workspace.id} />

      <ProjectsSection workspace={workspace} />

      <MembersSection workspace={workspace} />

      {canManageInvitations(workspace) && <InvitationsSection workspace={workspace} />}

      <WorkspaceActivity workspaceId={workspace.id} />
    </section>
  )
}
