import { zodResolver } from '@hookform/resolvers/zod'
import { createInvitationBodySchema, INVITATION_STATUSES, type AssignableRole } from '@teamboard/contracts'
import { useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import type { z } from 'zod'
import { EmptyState } from '@/components/feedback/EmptyState'
import { ErrorState } from '@/components/feedback/ErrorState'
import { LoadingState } from '@/components/feedback/LoadingState'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { TextField } from '@/features/auth/components/TextField'
import { isApiError } from '@/lib/api/errors'
import type { Workspace } from '../workspaces/api'
import { ROLE_LABELS } from '../workspaces/roles'
import type { Invitation, InvitationListParams, InvitationStatus } from './api'
import { describeInvitationError } from './errorMessages'
import { useCreateInvitation, useInvitations, useRevokeInvitation } from './hooks'

type FormInput = z.input<typeof createInvitationBodySchema>
type FormOutput = z.output<typeof createInvitationBodySchema>

const SELECT_CLASS =
  'h-9 rounded-md border border-input bg-transparent px-3 text-sm shadow-xs focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none dark:bg-input/30'

const STATUS_LABELS: Record<InvitationStatus | 'all', string> = {
  pending: 'Đang chờ',
  accepted: 'Đã nhận',
  revoked: 'Đã thu hồi',
  expired: 'Hết hạn',
  all: 'Tất cả',
}

// Chỉ để ẩn/hiện cho gọn giao diện; backend quyết định quyền thật (docs/API.md mục 9).
// Owner mời được mọi vai trò; admin chỉ member/viewer; vai trò khác không quản lý lời mời.
export function canManageInvitations(workspace: Workspace): boolean {
  return workspace.role === 'owner' || workspace.role === 'admin'
}

function invitableRoles(workspace: Workspace): AssignableRole[] {
  return workspace.role === 'owner' ? ['admin', 'member', 'viewer'] : ['member', 'viewer']
}

export function InvitationsSection({ workspace }: { workspace: Workspace }) {
  const [params, setParams] = useState<InvitationListParams>({ page: 1, status: 'pending' })
  const [created, setCreated] = useState<{ email: string; acceptUrl: string } | null>(null)
  const invitations = useInvitations(workspace.id, params, true)
  const revoke = useRevokeInvitation(workspace.id)
  const meta = invitations.data?.meta

  return (
    <section aria-labelledby="invitations-heading" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 id="invitations-heading" className="text-xl font-semibold">Lời mời</h2>
        <div className="space-y-2">
          <Label htmlFor="invitation-status-filter">Trạng thái</Label>
          <select
            id="invitation-status-filter"
            className={SELECT_CLASS}
            value={params.status}
            onChange={event => setParams({ page: 1, status: event.target.value as InvitationListParams['status'] })}
          >
            {[...INVITATION_STATUSES, 'all' as const].map(status => (
              <option key={status} value={status}>{STATUS_LABELS[status]}</option>
            ))}
          </select>
        </div>
      </div>

      {workspace.archivedAt ? (
        <p role="status" className="rounded-md border bg-muted/50 p-3 text-sm">
          Nhóm đã được lưu trữ nên không thể mời thêm hay thu hồi lời mời. Hãy khôi phục nhóm trước.
        </p>
      ) : (
        <InviteForm workspace={workspace} onCreated={setCreated} />
      )}

      {created && <CreatedLink created={created} onClose={() => setCreated(null)} />}

      {invitations.isPending ? (
        <LoadingState message="Đang tải danh sách lời mời…" />
      ) : invitations.isError && !invitations.data ? (
        <ErrorState
          title="Không tải được danh sách lời mời"
          description={describeInvitationError(invitations.error, 'load')}
          onRetry={() => void invitations.refetch()}
        />
      ) : invitations.data!.data.length === 0 ? (
        <EmptyState title="Chưa có lời mời nào" description="Không có lời mời nào khớp với trạng thái này." />
      ) : (
        <ul className="divide-y rounded-lg border" aria-label="Danh sách lời mời">
          {invitations.data!.data.map(invitation => (
            <InvitationRow
              key={invitation.id}
              invitation={invitation}
              canRevoke={!workspace.archivedAt && invitation.status === 'pending'}
              revoking={revoke.isPending && revoke.variables === invitation.id}
              busy={revoke.isPending}
              onRevoke={() => {
                revoke.reset()
                revoke.mutate(invitation.id)
              }}
            />
          ))}
        </ul>
      )}

      {meta && meta.totalPages > 1 && (
        <nav aria-label="Phân trang lời mời" className="flex items-center justify-between gap-3">
          <Button
            type="button"
            variant="outline"
            disabled={params.page <= 1}
            onClick={() => setParams(current => ({ ...current, page: current.page - 1 }))}
          >
            Trang trước
          </Button>
          <span className="text-sm text-muted-foreground">Trang {meta.page} / {meta.totalPages}</span>
          <Button
            type="button"
            variant="outline"
            disabled={params.page >= meta.totalPages}
            onClick={() => setParams(current => ({ ...current, page: current.page + 1 }))}
          >
            Trang sau
          </Button>
        </nav>
      )}

      {revoke.isError && (
        <p role="alert" className="text-sm text-destructive">{describeInvitationError(revoke.error, 'revoke')}</p>
      )}
    </section>
  )
}

function InviteForm({
  workspace,
  onCreated,
}: {
  workspace: Workspace
  onCreated: (created: { email: string; acceptUrl: string }) => void
}) {
  const create = useCreateInvitation(workspace.id)
  const [formError, setFormError] = useState<string | null>(null)
  // Cờ đổi ngay lập tức để bấm nhanh nhiều lần chỉ gửi một request.
  const inFlight = useRef(false)
  const roles = invitableRoles(workspace)

  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors },
  } = useForm<FormInput, unknown, FormOutput>({
    resolver: zodResolver(createInvitationBodySchema),
    defaultValues: { email: '', role: 'member' },
  })

  async function onValid(values: FormOutput) {
    if (inFlight.current) return
    inFlight.current = true
    setFormError(null)
    try {
      const result = await create.mutateAsync(values)
      // Link chỉ có trong response này: giữ trong RAM của trang để người mời sao chép, không lưu ở đâu khác.
      onCreated({ email: result.invitation.email, acceptUrl: result.acceptUrl })
      reset({ email: '', role: values.role })
    } catch (error) {
      // Giữ nguyên nội dung form để người dùng sửa và gửi lại.
      if (isApiError(error, 'VALIDATION_ERROR')) {
        const field = error.fields.find(item => item.path === 'email' || item.path === 'role')
        if (field) {
          setError(field.path as 'email' | 'role', { message: field.message })
          return
        }
      }
      setFormError(describeInvitationError(error, 'create'))
    } finally {
      inFlight.current = false
    }
  }

  return (
    <form
      noValidate
      aria-label="Mời thành viên"
      aria-busy={create.isPending}
      className="max-w-xl space-y-3 rounded-lg border p-4"
      onSubmit={handleSubmit(onValid)}
    >
      <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-start">
        <TextField
          id="invite-email"
          label="Email người được mời"
          type="email"
          autoComplete="off"
          error={errors.email?.message}
          {...register('email')}
        />
        <div className="space-y-2">
          <Label htmlFor="invite-role">Vai trò</Label>
          <select id="invite-role" className={SELECT_CLASS} {...register('role')}>
            {roles.map(role => (
              <option key={role} value={role}>{ROLE_LABELS[role]}</option>
            ))}
          </select>
          {errors.role?.message && <p role="alert" className="text-sm text-destructive">{errors.role.message}</p>}
        </div>
      </div>
      <p className="text-sm text-muted-foreground">
        TeamBoard chưa gửi email. Sau khi tạo, bạn sao chép link rồi gửi cho đúng người được mời; link có hiệu lực 7 ngày.
      </p>
      {formError && <p role="alert" className="text-sm text-destructive">{formError}</p>}
      <Button type="submit" disabled={create.isPending}>
        {create.isPending ? 'Đang tạo lời mời…' : 'Tạo lời mời'}
      </Button>
    </form>
  )
}

function CreatedLink({ created, onClose }: { created: { email: string; acceptUrl: string }; onClose: () => void }) {
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle')

  async function copy() {
    try {
      await navigator.clipboard.writeText(created.acceptUrl)
      setCopyState('copied')
    } catch {
      // Trình duyệt chặn clipboard (trang không an toàn, thiếu quyền): để người dùng tự chọn và sao chép.
      setCopyState('failed')
    }
  }

  return (
    <div role="status" className="max-w-xl space-y-3 rounded-lg border border-primary/40 bg-muted/40 p-4">
      <p className="font-medium">Đã tạo lời mời cho {created.email}</p>
      <p className="text-sm text-muted-foreground">
        Link chỉ hiện đúng một lần này. Hãy sao chép và gửi cho người được mời; nếu mất, bạn cần tạo lời mời mới.
      </p>
      <div className="space-y-2">
        <Label htmlFor="invite-link">Link mời</Label>
        <input
          id="invite-link"
          readOnly
          value={created.acceptUrl}
          onFocus={event => event.currentTarget.select()}
          className="h-9 w-full rounded-md border border-input bg-background px-3 font-mono text-xs"
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" onClick={() => void copy()}>Sao chép link</Button>
        <Button type="button" size="sm" variant="outline" onClick={onClose}>Đã gửi xong, ẩn link</Button>
        {copyState === 'copied' && <span className="text-sm">Đã sao chép.</span>}
        {copyState === 'failed' && (
          <span role="alert" className="text-sm text-destructive">
            Không sao chép tự động được. Hãy chọn link ở trên và sao chép thủ công.
          </span>
        )}
      </div>
    </div>
  )
}

type InvitationRowProps = {
  invitation: Invitation
  canRevoke: boolean
  revoking: boolean
  busy: boolean
  onRevoke: () => void
}

function InvitationRow({ invitation, canRevoke, revoking, busy, onRevoke }: InvitationRowProps) {
  // 'pending' trong database KHÔNG tự đổi khi hết hạn; giao diện nói rõ lời mời chờ nhưng không còn dùng được.
  const unusable = invitation.status === 'pending' && !invitation.canAccept
  const statusText = unusable ? 'Chờ nhưng không còn dùng được' : STATUS_LABELS[invitation.status]

  return (
    <li className="flex flex-wrap items-center justify-between gap-3 p-4">
      <div className="min-w-0">
        <p className="truncate font-medium">{invitation.email}</p>
        <p className="text-xs text-muted-foreground">
          {ROLE_LABELS[invitation.role]} · {statusText}
          {invitation.status === 'pending' && ` · hạn ${new Date(invitation.expiresAt).toLocaleDateString('vi-VN')}`}
          {invitation.status === 'accepted' && invitation.acceptedBy && ` · bởi ${invitation.acceptedBy.email}`}
          {` · mời bởi ${invitation.invitedBy.email}`}
        </p>
      </div>
      {canRevoke && (
        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={onRevoke}>
          {revoking ? 'Đang thu hồi…' : 'Thu hồi'}
          <span className="sr-only"> lời mời {invitation.email}</span>
        </Button>
      )}
    </li>
  )
}
