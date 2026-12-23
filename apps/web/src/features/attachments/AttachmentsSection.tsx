import { ATTACHMENT_MAX_PER_TASK } from '@teamboard/contracts'
import { useRef, useState } from 'react'
import { ErrorState } from '@/components/feedback/ErrorState'
import { LoadingState } from '@/components/feedback/LoadingState'
import { Button } from '@/components/ui/button'
import { useSession } from '@/features/auth/hooks'
import type { Task } from '@/features/tasks/api'
import type { Workspace } from '@/features/workspaces/api'
import { downloadUrl, type TaskAttachment } from './api'
import { ALLOWED_TYPES_TEXT, checkFileBeforeUpload, describeAttachmentError } from './errorMessages'
import { useAttachments, useDeleteAttachment, useUploadAttachment } from './hooks'

// Viết được khi: không phải viewer, nhóm/dự án/công việc đều chưa lưu trữ. Chỉ để ẩn/hiện nút cho gọn;
// quyền thật do backend quyết định ở mỗi request.
function canWrite(workspace: Workspace, task: Task): boolean {
  return workspace.role !== 'viewer' && !workspace.archivedAt && !task.effectiveArchived
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

export function AttachmentsSection({ workspace, task }: { workspace: Workspace; task: Task }) {
  const attachments = useAttachments(workspace.id, task.id)
  const upload = useUploadAttachment(workspace.id, task.id)
  const session = useSession()
  const meId = session.data?.user.id
  const writable = canWrite(workspace, task)
  const moderator = workspace.role === 'owner' || workspace.role === 'admin'
  const inputRef = useRef<HTMLInputElement>(null)
  const [error, setError] = useState<string | null>(null)
  const count = attachments.data?.length ?? 0

  async function onPick(files: FileList | null) {
    const file = files?.[0]
    if (inputRef.current) inputRef.current.value = ''
    if (!file || upload.isPending) return
    const problem = checkFileBeforeUpload(file)
    if (problem) {
      setError(problem)
      return
    }
    setError(null)
    try {
      await upload.mutateAsync(file)
    } catch (caught) {
      setError(describeAttachmentError(caught, 'upload'))
    }
  }

  return (
    <section aria-labelledby="attachments-heading" className="max-w-2xl space-y-4">
      <h2 id="attachments-heading" className="text-lg font-medium">
        Tệp đính kèm{attachments.data ? ` (${count})` : ''}
      </h2>

      {attachments.isPending ? (
        <LoadingState message="Đang tải tệp đính kèm…" />
      ) : attachments.isError && !attachments.data ? (
        <ErrorState
          title="Không tải được tệp đính kèm"
          description={describeAttachmentError(attachments.error, 'load')}
          onRetry={() => void attachments.refetch()}
        />
      ) : attachments.data!.length === 0 ? (
        <p className="text-sm text-muted-foreground">Chưa có tệp đính kèm nào.</p>
      ) : (
        <ul className="divide-y rounded-lg border" aria-label="Danh sách tệp đính kèm">
          {attachments.data!.map(attachment => (
            <AttachmentItem
              key={attachment.id}
              workspaceId={workspace.id}
              taskId={task.id}
              attachment={attachment}
              canDelete={writable && (attachment.uploader.id === meId || moderator)}
            />
          ))}
        </ul>
      )}

      {writable ? (
        <div className="space-y-2">
          <label htmlFor="attachment-file" className="text-sm font-medium">Thêm tệp đính kèm</label>
          <input
            ref={inputRef}
            id="attachment-file"
            type="file"
            accept="image/png,image/jpeg,image/gif,image/webp,application/pdf,text/plain"
            disabled={upload.isPending || count >= ATTACHMENT_MAX_PER_TASK}
            onChange={event => void onPick(event.target.files)}
            className="block w-full text-sm file:mr-3 file:rounded-md file:border file:bg-transparent file:px-3 file:py-1.5 file:text-sm"
          />
          <p className="text-xs text-muted-foreground">
            Tối đa 5 MB mỗi tệp, {ATTACHMENT_MAX_PER_TASK} tệp mỗi công việc: {ALLOWED_TYPES_TEXT}.
          </p>
          {upload.isPending && <p role="status" className="text-sm text-muted-foreground">Đang tải lên…</p>}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          {workspace.role === 'viewer'
            ? 'Bạn có vai trò “Người xem” nên chỉ xem và tải được tệp.'
            : 'Không thể thay đổi tệp vì nhóm, dự án hoặc công việc đã được lưu trữ.'}
        </p>
      )}
    </section>
  )
}

function AttachmentItem({
  workspaceId,
  taskId,
  attachment,
  canDelete,
}: {
  workspaceId: string
  taskId: string
  attachment: TaskAttachment
  canDelete: boolean
}) {
  const remove = useDeleteAttachment(workspaceId, taskId)
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function doDelete() {
    if (remove.isPending) return
    setError(null)
    try {
      await remove.mutateAsync(attachment.id)
    } catch (caught) {
      setConfirming(false)
      setError(describeAttachmentError(caught, 'delete'))
    }
  }

  return (
    <li className="space-y-1 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <a
          href={downloadUrl(workspaceId, taskId, attachment.id)}
          download={attachment.fileName}
          className="break-all text-sm font-medium underline-offset-4 hover:underline"
        >
          {attachment.fileName}
        </a>
        {canDelete &&
          (confirming ? (
            <span className="flex gap-2">
              <Button type="button" size="sm" variant="destructive" disabled={remove.isPending} onClick={() => void doDelete()}>
                {remove.isPending ? 'Đang xóa…' : `Xác nhận xóa ${attachment.fileName}`}
              </Button>
              <Button type="button" size="sm" variant="outline" disabled={remove.isPending} onClick={() => setConfirming(false)}>
                Hủy
              </Button>
            </span>
          ) : (
            <Button type="button" size="sm" variant="outline" onClick={() => setConfirming(true)}>
              {`Xóa ${attachment.fileName}`}
            </Button>
          ))}
      </div>
      <p className="text-xs text-muted-foreground">
        {formatSize(attachment.sizeBytes)} · {attachment.uploader.email} · {new Date(attachment.createdAt).toLocaleString('vi-VN')}
      </p>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </li>
  )
}
