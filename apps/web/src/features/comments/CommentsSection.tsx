import { zodResolver } from '@hookform/resolvers/zod'
import { commentBodySchema } from '@teamboard/contracts'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { ErrorState } from '@/components/feedback/ErrorState'
import { LoadingState } from '@/components/feedback/LoadingState'
import { Button } from '@/components/ui/button'
import { useSession } from '@/features/auth/hooks'
import type { Task } from '@/features/tasks/api'
import type { Workspace } from '@/features/workspaces/api'
import { COMMENTS_PAGE_SIZE, type TaskComment } from './api'
import { describeCommentError } from './errorMessages'
import { useComments, useCreateComment, useDeleteComment, useUpdateComment } from './hooks'

const formSchema = z.object({ body: commentBodySchema })
type FormInput = z.input<typeof formSchema>

const TEXTAREA_CLASS =
  'min-h-20 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none dark:bg-input/30'

// Viết được khi: không phải viewer, nhóm/dự án/công việc đều chưa lưu trữ. Chỉ để ẩn/hiện form cho gọn;
// quyền thật do backend quyết định ở mỗi request.
function canWrite(workspace: Workspace, task: Task): boolean {
  return workspace.role !== 'viewer' && !workspace.archivedAt && !task.effectiveArchived
}

export function CommentsSection({ workspace, task }: { workspace: Workspace; task: Task }) {
  const [page, setPage] = useState(1)
  const comments = useComments(workspace.id, task.id, page)
  const session = useSession()
  const meId = session.data?.user.id
  const writable = canWrite(workspace, task)
  const moderator = workspace.role === 'owner' || workspace.role === 'admin'
  const meta = comments.data?.meta

  return (
    <section aria-labelledby="comments-heading" className="max-w-2xl space-y-4">
      <h2 id="comments-heading" className="text-lg font-medium">
        Bình luận{meta ? ` (${meta.total})` : ''}
      </h2>

      {comments.isPending ? (
        <LoadingState message="Đang tải bình luận…" />
      ) : comments.isError && !comments.data ? (
        <ErrorState
          title="Không tải được bình luận"
          description={describeCommentError(comments.error, 'load')}
          onRetry={() => void comments.refetch()}
        />
      ) : comments.data!.data.length === 0 ? (
        <p className="text-sm text-muted-foreground">Chưa có bình luận nào.</p>
      ) : (
        <ul className="divide-y rounded-lg border" aria-label="Danh sách bình luận">
          {comments.data!.data.map(comment => (
            <CommentItem
              key={comment.id}
              workspaceId={workspace.id}
              taskId={task.id}
              comment={comment}
              canEdit={writable && comment.author.id === meId}
              canDelete={writable && (comment.author.id === meId || moderator)}
            />
          ))}
        </ul>
      )}

      {meta && meta.totalPages > 1 && (
        <nav aria-label="Phân trang bình luận" className="flex items-center justify-between gap-3">
          <Button type="button" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            Trang trước
          </Button>
          <span className="text-sm text-muted-foreground">Trang {meta.page} / {meta.totalPages}</span>
          <Button type="button" variant="outline" disabled={page >= meta.totalPages} onClick={() => setPage(page + 1)}>
            Trang sau
          </Button>
        </nav>
      )}

      {writable ? (
        <NewCommentForm
          workspaceId={workspace.id}
          taskId={task.id}
          // Gửi xong chuyển tới trang cuối để thấy bình luận vừa viết (cũ trước, mới sau).
          onCreated={() => setPage(Math.max(1, Math.ceil(((meta?.total ?? 0) + 1) / COMMENTS_PAGE_SIZE)))}
        />
      ) : (
        <p className="text-sm text-muted-foreground">
          {workspace.role === 'viewer'
            ? 'Bạn có vai trò “Người xem” nên chỉ đọc được bình luận.'
            : 'Không thể bình luận vì nhóm, dự án hoặc công việc đã được lưu trữ.'}
        </p>
      )}
    </section>
  )
}

function NewCommentForm({ workspaceId, taskId, onCreated }: { workspaceId: string; taskId: string; onCreated: () => void }) {
  const create = useCreateComment(workspaceId, taskId)
  const form = useForm<FormInput>({ resolver: zodResolver(formSchema), defaultValues: { body: '' } })
  const [error, setError] = useState<string | null>(null)

  return (
    <form
      noValidate
      className="space-y-2"
      onSubmit={form.handleSubmit(async values => {
        if (create.isPending) return
        setError(null)
        try {
          await create.mutateAsync(commentBodySchema.parse(values.body))
          form.reset({ body: '' })
          onCreated()
        } catch (caught) {
          // Giữ nguyên chữ đã gõ để người dùng thử lại.
          setError(describeCommentError(caught, 'create'))
        }
      })}
    >
      <label htmlFor="new-comment" className="text-sm font-medium">Viết bình luận</label>
      <textarea id="new-comment" className={TEXTAREA_CLASS} maxLength={4000} {...form.register('body')} />
      {form.formState.errors.body && <p role="alert" className="text-sm text-destructive">{form.formState.errors.body.message}</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="submit" disabled={create.isPending}>{create.isPending ? 'Đang gửi…' : 'Gửi bình luận'}</Button>
    </form>
  )
}

function CommentItem({
  workspaceId,
  taskId,
  comment,
  canEdit,
  canDelete,
}: {
  workspaceId: string
  taskId: string
  comment: TaskComment
  canEdit: boolean
  canDelete: boolean
}) {
  const update = useUpdateComment(workspaceId, taskId)
  const remove = useDeleteComment(workspaceId, taskId)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(comment.body)
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [draftError, setDraftError] = useState<string | null>(null)

  async function save() {
    if (update.isPending) return
    const parsed = commentBodySchema.safeParse(draft)
    if (!parsed.success) {
      setDraftError(parsed.error.issues[0]?.message ?? 'Nội dung không hợp lệ.')
      return
    }
    setDraftError(null)
    setError(null)
    try {
      await update.mutateAsync({ id: comment.id, body: parsed.data })
      setEditing(false)
    } catch (caught) {
      setError(describeCommentError(caught, 'update'))
    }
  }

  return (
    <li className="space-y-2 p-4">
      <p className="text-xs text-muted-foreground">
        <span className="font-medium text-foreground">{comment.author.email}</span> ·{' '}
        {new Date(comment.createdAt).toLocaleString('vi-VN')}
        {comment.editedAt && ' · đã sửa'}
      </p>

      {editing ? (
        <div className="space-y-2">
          <label htmlFor={`edit-${comment.id}`} className="sr-only">Sửa bình luận</label>
          <textarea
            id={`edit-${comment.id}`}
            className={TEXTAREA_CLASS}
            maxLength={4000}
            value={draft}
            onChange={event => setDraft(event.target.value)}
          />
          {draftError && <p role="alert" className="text-sm text-destructive">{draftError}</p>}
          <div className="flex gap-2">
            <Button type="button" size="sm" disabled={update.isPending} onClick={() => void save()}>
              {update.isPending ? 'Đang lưu…' : 'Lưu bình luận'}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={update.isPending}
              onClick={() => {
                setEditing(false)
                setDraft(comment.body)
                setDraftError(null)
                setError(null)
              }}
            >
              Hủy
            </Button>
          </div>
        </div>
      ) : (
        // whitespace-pre-line + React tự escape: nội dung luôn hiển thị như văn bản thuần.
        <p className="whitespace-pre-line break-words text-sm">{comment.body}</p>
      )}

      {!editing && (canEdit || canDelete) && (
        <div className="flex flex-wrap gap-2">
          {canEdit && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setDraft(comment.body)
                setEditing(true)
              }}
            >
              Sửa
            </Button>
          )}
          {canDelete && !confirming && (
            <Button type="button" size="sm" variant="outline" onClick={() => { remove.reset(); setConfirming(true) }}>
              Xóa
            </Button>
          )}
          {canDelete && confirming && (
            <>
              <span className="self-center text-sm font-medium">Xóa bình luận này?</span>
              <Button
                type="button"
                size="sm"
                variant="destructive"
                disabled={remove.isPending}
                onClick={() => {
                  if (!remove.isPending) remove.mutate(comment.id, { onSettled: () => setConfirming(false) })
                }}
              >
                {remove.isPending ? 'Đang xóa…' : 'Xác nhận xóa'}
              </Button>
              <Button type="button" size="sm" variant="outline" disabled={remove.isPending} onClick={() => setConfirming(false)}>
                Hủy
              </Button>
            </>
          )}
        </div>
      )}

      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {remove.isError && <p role="alert" className="text-sm text-destructive">{describeCommentError(remove.error, 'delete')}</p>}
    </li>
  )
}
