import { WORKSPACE_ROLES, type WorkspaceRole } from '@teamboard/contracts'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { EmptyState } from '@/components/feedback/EmptyState'
import { ErrorState } from '@/components/feedback/ErrorState'
import { LoadingState } from '@/components/feedback/LoadingState'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { useSession } from '@/features/auth/hooks'
import type { Workspace } from '../api'
import { RoleBadge } from '../components/WorkspaceBadges'
import { ROLE_LABELS } from '../roles'
import type { AssignableRole, Member, MemberListParams } from './api'
import { describeMemberError } from './errorMessages'
import { useChangeMemberRole, useLeaveWorkspace, useMembers, useRemoveMember, useTransferOwner } from './hooks'
import { assignableRoles, canLeave, canManageMember, canTransferOwnership } from './permissions'

const SELECT_CLASS =
  'h-9 rounded-md border border-input bg-transparent px-3 text-sm shadow-xs focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none dark:bg-input/30'

// Một thao tác đang chờ xác nhận trên MỘT dòng (gỡ hoặc chuyển quyền). Chỉ một dòng được mở xác nhận tại một thời điểm.
type Pending = { kind: 'remove' | 'transfer'; userId: string } | null

export function MembersSection({ workspace }: { workspace: Workspace }) {
  const [params, setParams] = useState<MemberListParams>({ page: 1, role: 'all' })
  const [pending, setPending] = useState<Pending>(null)
  const members = useMembers(workspace.id, params)
  const session = useSession()
  const selfId = session.data?.user.id

  const changeRole = useChangeMemberRole(workspace.id)
  const remove = useRemoveMember(workspace.id)
  const transfer = useTransferOwner(workspace.id)

  const roles = assignableRoles(workspace)
  const meta = members.data?.meta

  // Mỗi thao tác chỉ hiện lỗi của chính nó; bắt đầu thao tác mới thì xóa lỗi cũ.
  const resetErrors = () => {
    changeRole.reset()
    remove.reset()
    transfer.reset()
  }

  return (
    <section aria-labelledby="members-heading" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 id="members-heading" className="text-xl font-semibold">Thành viên</h2>
        <div className="space-y-2">
          <Label htmlFor="member-role-filter">Lọc theo vai trò</Label>
          <select
            id="member-role-filter"
            className={SELECT_CLASS}
            value={params.role}
            onChange={event => setParams({ page: 1, role: event.target.value as WorkspaceRole | 'all' })}
          >
            <option value="all">Tất cả</option>
            {WORKSPACE_ROLES.map(role => (
              <option key={role} value={role}>{ROLE_LABELS[role]}</option>
            ))}
          </select>
        </div>
      </div>

      {members.isPending ? (
        <LoadingState message="Đang tải danh sách thành viên…" />
      ) : members.isError && !members.data ? (
        <ErrorState
          title="Không tải được danh sách thành viên"
          description={describeMemberError(members.error, 'load')}
          onRetry={() => void members.refetch()}
        />
      ) : members.data!.data.length === 0 ? (
        <EmptyState title="Không có thành viên nào" description="Không có ai khớp với bộ lọc vai trò này." />
      ) : (
        <ul className="divide-y rounded-lg border" aria-label="Danh sách thành viên">
          {members.data!.data.map(member => (
            <MemberRow
              key={member.user.id}
              member={member}
              isSelf={member.user.id === selfId}
              canManage={canManageMember(workspace, member, selfId)}
              canTransfer={canTransferOwnership(workspace, member, selfId)}
              roles={roles}
              pending={pending?.userId === member.user.id ? pending.kind : null}
              busy={changeRole.isPending || remove.isPending || transfer.isPending}
              onChangeRole={role => {
                resetErrors()
                setPending(null)
                changeRole.mutate({ userId: member.user.id, role })
              }}
              onAsk={kind => {
                resetErrors()
                setPending({ kind, userId: member.user.id })
              }}
              onCancel={() => setPending(null)}
              onConfirmRemove={() => remove.mutate(member.user.id, { onSettled: () => setPending(null) })}
              onConfirmTransfer={() => transfer.mutate(member.user.id, { onSettled: () => setPending(null) })}
            />
          ))}
        </ul>
      )}

      {meta && meta.totalPages > 1 && (
        <nav aria-label="Phân trang thành viên" className="flex items-center justify-between gap-3">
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

      {changeRole.isError && (
        <p role="alert" className="text-sm text-destructive">{describeMemberError(changeRole.error, 'changeRole')}</p>
      )}
      {remove.isError && (
        <p role="alert" className="text-sm text-destructive">{describeMemberError(remove.error, 'remove')}</p>
      )}
      {transfer.isError && (
        <p role="alert" className="text-sm text-destructive">{describeMemberError(transfer.error, 'transfer')}</p>
      )}

      {canLeave(workspace) && <LeaveBlock workspace={workspace} />}
    </section>
  )
}

type MemberRowProps = {
  member: Member
  isSelf: boolean
  canManage: boolean
  canTransfer: boolean
  roles: AssignableRole[]
  pending: 'remove' | 'transfer' | null
  busy: boolean
  onChangeRole: (role: AssignableRole) => void
  onAsk: (kind: 'remove' | 'transfer') => void
  onCancel: () => void
  onConfirmRemove: () => void
  onConfirmTransfer: () => void
}

function MemberRow(props: MemberRowProps) {
  const { member, isSelf, canManage, canTransfer, roles, pending, busy } = props
  const email = member.user.email

  return (
    <li className="space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-medium">
            {email}
            {isSelf && <span className="ml-2 text-xs font-normal text-muted-foreground">(bạn)</span>}
          </p>
          <p className="text-xs text-muted-foreground">
            Tham gia {new Date(member.joinedAt).toLocaleDateString('vi-VN')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canManage ? (
            <select
              aria-label={`Vai trò của ${email}`}
              className={SELECT_CLASS}
              value={member.role}
              disabled={busy}
              onChange={event => props.onChangeRole(event.target.value as AssignableRole)}
            >
              {roles.map(role => (
                <option key={role} value={role}>{ROLE_LABELS[role]}</option>
              ))}
            </select>
          ) : (
            <RoleBadge role={member.role} />
          )}

          {canManage && (
            <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => props.onAsk('remove')}>
              Gỡ<span className="sr-only"> {email} khỏi nhóm</span>
            </Button>
          )}
          {canTransfer && (
            <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => props.onAsk('transfer')}>
              Chuyển quyền sở hữu<span className="sr-only"> cho {email}</span>
            </Button>
          )}
        </div>
      </div>

      {pending === 'remove' && (
        <div className="space-y-2 rounded-md border bg-muted/40 p-3">
          <p className="text-sm font-medium">Gỡ {email} khỏi nhóm?</p>
          <div className="flex gap-2">
            <Button type="button" variant="destructive" size="sm" disabled={busy} onClick={props.onConfirmRemove}>
              {busy ? 'Đang gỡ…' : 'Xác nhận gỡ'}
            </Button>
            <Button type="button" variant="outline" size="sm" disabled={busy} onClick={props.onCancel}>Hủy</Button>
          </div>
        </div>
      )}

      {pending === 'transfer' && (
        <div className="space-y-2 rounded-md border bg-muted/40 p-3">
          <p className="text-sm font-medium">Chuyển quyền sở hữu nhóm cho {email}?</p>
          <p className="text-sm text-muted-foreground">
            Họ sẽ trở thành chủ sở hữu, còn bạn trở thành quản trị viên và không thể tự lấy lại quyền sở hữu.
          </p>
          <div className="flex gap-2">
            <Button type="button" variant="destructive" size="sm" disabled={busy} onClick={props.onConfirmTransfer}>
              {busy ? 'Đang chuyển…' : 'Xác nhận chuyển'}
            </Button>
            <Button type="button" variant="outline" size="sm" disabled={busy} onClick={props.onCancel}>Hủy</Button>
          </div>
        </div>
      )}
    </li>
  )
}

function LeaveBlock({ workspace }: { workspace: Workspace }) {
  const navigate = useNavigate()
  const leave = useLeaveWorkspace(workspace.id)
  const [confirming, setConfirming] = useState(false)

  return (
    <div className="max-w-md space-y-3 rounded-lg border p-4">
      <h3 className="font-medium">Rời nhóm</h3>
      <p className="text-sm text-muted-foreground">
        Bạn sẽ không còn thấy nhóm này nữa. Muốn quay lại, cần được mời lại.
      </p>
      {confirming ? (
        <div className="space-y-3">
          <p className="text-sm font-medium">Rời nhóm “{workspace.name}”?</p>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="destructive"
              disabled={leave.isPending}
              onClick={() => {
                if (leave.isPending) return
                leave.mutate(undefined, {
                  onSuccess: () => navigate('/workspaces', { replace: true }),
                  onSettled: () => setConfirming(false),
                })
              }}
            >
              {leave.isPending ? 'Đang rời nhóm…' : 'Xác nhận rời nhóm'}
            </Button>
            <Button type="button" variant="outline" disabled={leave.isPending} onClick={() => setConfirming(false)}>
              Hủy
            </Button>
          </div>
        </div>
      ) : (
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            leave.reset()
            setConfirming(true)
          }}
        >
          Rời nhóm
        </Button>
      )}
      {leave.isError && (
        <p role="alert" className="text-sm text-destructive">{describeMemberError(leave.error, 'leave')}</p>
      )}
    </div>
  )
}
