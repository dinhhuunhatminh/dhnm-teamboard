import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { EmptyState } from '@/components/feedback/EmptyState'
import { ErrorState } from '@/components/feedback/ErrorState'
import { LoadingState } from '@/components/feedback/LoadingState'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { ArchiveFilter, WorkspaceListParams } from '../api'
import { ArchivedBadge, RoleBadge } from '../components/WorkspaceBadges'
import { WorkspaceNameForm } from '../components/WorkspaceNameForm'
import { describeWorkspaceError } from '../errorMessages'
import { useCreateWorkspace, useWorkspaceList } from '../hooks'

const ARCHIVE_OPTIONS: { value: ArchiveFilter; label: string }[] = [
  { value: 'active', label: 'Đang hoạt động' },
  { value: 'archived', label: 'Đã lưu trữ' },
  { value: 'all', label: 'Tất cả' },
]

// Bộ lọc nằm trong URL (?page=&q=&archive=): tải lại trang hay gửi link vẫn thấy đúng kết quả.
// URL do người dùng gõ được nên đọc phải phòng thủ: giá trị sai rơi về mặc định thay vì gửi lên server rồi nhận 400.
function readParams(search: URLSearchParams): WorkspaceListParams {
  const rawPage = search.get('page') ?? ''
  const page = /^\d{1,6}$/.test(rawPage) && Number(rawPage) >= 1 ? Number(rawPage) : 1
  const rawArchive = search.get('archive')
  const archive: ArchiveFilter = rawArchive === 'archived' || rawArchive === 'all' ? rawArchive : 'active'
  const q = [...(search.get('q') ?? '').trim()].slice(0, 100).join('')
  return { page, q, archive }
}

export function WorkspaceListPage() {
  const navigate = useNavigate()
  const [search, setSearch] = useSearchParams()
  const params = readParams(search)
  const list = useWorkspaceList(params)
  const create = useCreateWorkspace()
  const [draft, setDraft] = useState(params.q)

  function update(next: Partial<WorkspaceListParams>) {
    const merged = { ...params, ...next }
    const query = new URLSearchParams()
    if (merged.q) query.set('q', merged.q)
    if (merged.archive !== 'active') query.set('archive', merged.archive)
    if (merged.page > 1) query.set('page', String(merged.page))
    setSearch(query)
  }

  function onSearch(event: FormEvent) {
    event.preventDefault()
    // Tìm mới thì về trang 1: trang hiện tại có thể không còn tồn tại với kết quả mới.
    update({ q: draft.trim(), page: 1 })
  }

  const filtered = params.q !== '' || params.archive !== 'active'
  const meta = list.data?.meta
  const items = list.data?.data ?? []

  return (
    <section className="space-y-8" aria-labelledby="workspaces-heading">
      <div className="space-y-2">
        <h1 id="workspaces-heading" className="text-3xl font-semibold tracking-tight">Workspace của tôi</h1>
        <p className="text-muted-foreground">Quản lý các nhóm bạn tham gia.</p>
      </div>

      <section aria-labelledby="create-heading" className="max-w-md space-y-3 rounded-lg border p-4">
        <h2 id="create-heading" className="font-medium">Tạo nhóm mới</h2>
        <WorkspaceNameForm
          action="create"
          idPrefix="create"
          submitLabel="Tạo nhóm"
          pendingLabel="Đang tạo…"
          submit={name => create.mutateAsync(name)}
          onSuccess={workspace => navigate(`/workspaces/${workspace.id}`)}
        />
      </section>

      <section aria-labelledby="list-heading" className="space-y-4">
        <h2 id="list-heading" className="font-medium">Danh sách nhóm</h2>

        <form role="search" className="flex flex-wrap items-end gap-3" onSubmit={onSearch}>
          <div className="space-y-2">
            <Label htmlFor="workspace-search">Tìm theo tên</Label>
            <Input
              id="workspace-search"
              type="search"
              className="w-64"
              value={draft}
              onChange={event => setDraft(event.target.value)}
            />
          </div>
          <Button type="submit" variant="secondary">Tìm</Button>
          <div className="space-y-2">
            <Label htmlFor="workspace-archive">Hiển thị</Label>
            <select
              id="workspace-archive"
              className="h-9 rounded-md border border-input bg-transparent px-3 text-sm shadow-xs focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none dark:bg-input/30"
              value={params.archive}
              onChange={event => update({ archive: event.target.value as ArchiveFilter, page: 1 })}
            >
              {ARCHIVE_OPTIONS.map(option => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </div>
        </form>

        {list.isPending ? (
          <LoadingState message="Đang tải danh sách nhóm…" />
        ) : list.isError && !list.data ? (
          <ErrorState
            title="Không tải được danh sách nhóm"
            description={describeWorkspaceError(list.error, 'load')}
            onRetry={() => void list.refetch()}
          />
        ) : items.length === 0 && meta && meta.total > 0 ? (
          // Trang vượt quá dữ liệu (ví dụ gõ ?page=99 hoặc vừa lưu trữ nhóm cuối của trang).
          <EmptyState
            title="Trang này không có nhóm nào"
            description="Có thể bạn đã đi quá trang cuối."
            action={<Button type="button" variant="outline" onClick={() => update({ page: 1 })}>Về trang đầu</Button>}
          />
        ) : items.length === 0 ? (
          filtered ? (
            <EmptyState
              title="Không có nhóm phù hợp"
              description="Thử đổi từ khóa hoặc bộ lọc."
              action={
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setDraft('')
                    setSearch(new URLSearchParams())
                  }}
                >
                  Xóa bộ lọc
                </Button>
              }
            />
          ) : (
            <EmptyState title="Bạn chưa có nhóm nào" description="Hãy tạo nhóm đầu tiên ở khung “Tạo nhóm mới” phía trên." />
          )
        ) : (
          <div aria-busy={list.isFetching} className="space-y-4">
            {list.isError && (
              <p role="alert" className="text-sm text-destructive">
                {describeWorkspaceError(list.error, 'load')} Đang hiển thị dữ liệu đã tải trước đó.
              </p>
            )}
            <ul className="divide-y rounded-lg border">
              {items.map(workspace => (
                <li key={workspace.id}>
                  <Link
                    to={`/workspaces/${workspace.id}`}
                    className="flex flex-wrap items-center justify-between gap-2 p-4 hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none"
                  >
                    <span className="font-medium">{workspace.name}</span>
                    <span className="flex items-center gap-2">
                      {workspace.archivedAt && <ArchivedBadge />}
                      <RoleBadge role={workspace.role} />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>

            {meta && meta.totalPages > 1 && (
              <nav aria-label="Phân trang" className="flex items-center justify-between gap-3">
                <Button type="button" variant="outline" disabled={meta.page <= 1} onClick={() => update({ page: meta.page - 1 })}>
                  Trang trước
                </Button>
                <p className="text-sm text-muted-foreground">
                  Trang {meta.page} / {meta.totalPages} ({meta.total} nhóm)
                </p>
                <Button
                  type="button"
                  variant="outline"
                  disabled={meta.page >= meta.totalPages}
                  onClick={() => update({ page: meta.page + 1 })}
                >
                  Trang sau
                </Button>
              </nav>
            )}
          </div>
        )}
      </section>
    </section>
  )
}
