import { TASK_STATUSES } from '@teamboard/contracts'
import { useState } from 'react'
import { Link } from 'react-router'
import { EmptyState } from '@/components/feedback/EmptyState'
import { ErrorState } from '@/components/feedback/ErrorState'
import { LoadingState } from '@/components/feedback/LoadingState'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ArchivedBadge } from '@/features/workspaces/components/WorkspaceBadges'
import { DEFAULT_TASK_PARAMS, type ArchiveFilter, type Task, type TaskListParams, type TaskSort, type TaskStatus } from './api'
import { describeTaskError } from './errorMessages'
import { useTasks } from './hooks'
import { formatDueDate, STATUS_LABELS, todayLocal } from './labels'

const SELECT_CLASS =
  'h-9 rounded-md border border-input bg-transparent px-3 text-sm shadow-xs focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none dark:bg-input/30'

const ARCHIVE_LABELS: Record<ArchiveFilter, string> = { active: 'Đang hoạt động', archived: 'Đã lưu trữ', all: 'Tất cả' }
const SORT_LABELS: Record<TaskSort, string> = {
  createdAt: 'Ngày tạo',
  updatedAt: 'Ngày cập nhật',
  title: 'Tiêu đề',
  dueDate: 'Hạn hoàn thành',
  position: 'Thứ tự trên bảng',
}

type TaskListProps = {
  workspaceId: string
  // Có projectId: danh sách trong một dự án. Không có: cả nhóm (có cột tên dự án).
  projectId?: string
  // Cố định bộ lọc người được giao (trang "Việc của tôi"): ẩn ô lọc người được giao.
  lockedAssignee?: 'me'
  idPrefix: string
  emptyHint: string
}

export function TaskList({ workspaceId, projectId, lockedAssignee, idPrefix, emptyHint }: TaskListProps) {
  const [params, setParams] = useState<TaskListParams>({ ...DEFAULT_TASK_PARAMS, assignee: lockedAssignee ?? 'all' })
  const [draft, setDraft] = useState('')
  const tasks = useTasks(workspaceId, projectId, params)
  const meta = tasks.data?.meta
  const filtered =
    params.q !== '' ||
    params.status !== 'all' ||
    params.archive !== 'active' ||
    (!lockedAssignee && params.assignee !== 'all')

  const update = (changes: Partial<TaskListParams>) => setParams(current => ({ ...current, ...changes, page: 1 }))

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <form
          role="search"
          className="flex items-end gap-2"
          onSubmit={event => {
            event.preventDefault()
            update({ q: draft.trim() })
          }}
        >
          <div className="space-y-2">
            <Label htmlFor={`${idPrefix}-search`}>Tìm công việc</Label>
            <Input
              id={`${idPrefix}-search`}
              value={draft}
              maxLength={100}
              autoComplete="off"
              onChange={event => setDraft(event.target.value)}
            />
          </div>
          <Button type="submit" variant="outline">Tìm</Button>
        </form>
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-status-filter`}>Lọc trạng thái</Label>
          <select
            id={`${idPrefix}-status-filter`}
            className={SELECT_CLASS}
            value={params.status}
            onChange={event => update({ status: event.target.value as TaskStatus | 'all' })}
          >
            <option value="all">Tất cả</option>
            {TASK_STATUSES.map(status => (
              <option key={status} value={status}>{STATUS_LABELS[status]}</option>
            ))}
          </select>
        </div>
        {!lockedAssignee && (
          <div className="space-y-2">
            <Label htmlFor={`${idPrefix}-assignee-filter`}>Lọc người được giao</Label>
            <select
              id={`${idPrefix}-assignee-filter`}
              className={SELECT_CLASS}
              value={params.assignee}
              onChange={event => update({ assignee: event.target.value })}
            >
              <option value="all">Tất cả</option>
              <option value="me">Giao cho tôi</option>
              <option value="unassigned">Chưa giao</option>
            </select>
          </div>
        )}
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-archive-filter`}>Lọc lưu trữ</Label>
          <select
            id={`${idPrefix}-archive-filter`}
            className={SELECT_CLASS}
            value={params.archive}
            onChange={event => update({ archive: event.target.value as ArchiveFilter })}
          >
            {(Object.keys(ARCHIVE_LABELS) as ArchiveFilter[]).map(value => (
              <option key={value} value={value}>{ARCHIVE_LABELS[value]}</option>
            ))}
          </select>
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-sort`}>Sắp xếp theo</Label>
          <select
            id={`${idPrefix}-sort`}
            className={SELECT_CLASS}
            value={params.sort}
            onChange={event => update({ sort: event.target.value as TaskSort })}
          >
            {(Object.keys(SORT_LABELS) as TaskSort[]).map(value => (
              <option key={value} value={value}>{SORT_LABELS[value]}</option>
            ))}
          </select>
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-order`}>Thứ tự</Label>
          <select
            id={`${idPrefix}-order`}
            className={SELECT_CLASS}
            value={params.order}
            onChange={event => update({ order: event.target.value as 'asc' | 'desc' })}
          >
            <option value="desc">Giảm dần</option>
            <option value="asc">Tăng dần</option>
          </select>
        </div>
      </div>

      {tasks.isPending ? (
        <LoadingState message="Đang tải danh sách công việc…" />
      ) : tasks.isError && !tasks.data ? (
        <ErrorState
          title="Không tải được danh sách công việc"
          description={describeTaskError(tasks.error, 'load')}
          onRetry={() => void tasks.refetch()}
        />
      ) : tasks.data!.data.length === 0 ? (
        <EmptyState
          title={filtered ? 'Không có công việc nào khớp' : 'Chưa có công việc nào'}
          description={filtered ? 'Thử đổi từ khóa hoặc bộ lọc.' : emptyHint}
        />
      ) : (
        <ul className="divide-y rounded-lg border" aria-label="Danh sách công việc">
          {tasks.data!.data.map(task => (
            <TaskRow key={task.id} task={task} showProject={!projectId} />
          ))}
        </ul>
      )}

      {meta && meta.totalPages > 1 && (
        <nav aria-label="Phân trang công việc" className="flex items-center justify-between gap-3">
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
    </div>
  )
}

function TaskRow({ task, showProject }: { task: Task; showProject: boolean }) {
  // Quá hạn: có hạn, hạn đã qua (so chuỗi ngày lịch), chưa hoàn thành và chưa lưu trữ.
  const overdue = task.dueDate !== null && task.dueDate < todayLocal() && task.status !== 'done' && !task.effectiveArchived

  return (
    <li className="space-y-1 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <Link
          to={`/workspaces/${task.workspaceId}/tasks/${task.id}`}
          className="font-medium underline-offset-4 hover:underline"
        >
          {task.title}
        </Link>
        <span className="inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium">
          {STATUS_LABELS[task.status]}
        </span>
        {task.effectiveArchived && <ArchivedBadge />}
        {overdue && (
          <span className="inline-flex items-center rounded-full bg-destructive/10 px-2 py-0.5 text-xs font-medium text-destructive">
            Quá hạn
          </span>
        )}
      </div>
      <p className="break-words text-xs text-muted-foreground">
        {showProject && <>Dự án {task.projectName} · </>}
        {task.assignee ? `Giao cho ${task.assignee.email}` : 'Chưa giao'}
        {task.dueDate && <> · Hạn {formatDueDate(task.dueDate)}</>}
      </p>
    </li>
  )
}
