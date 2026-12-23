import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { EmptyState } from '@/components/feedback/EmptyState'
import { ErrorState } from '@/components/feedback/ErrorState'
import { LoadingState } from '@/components/feedback/LoadingState'
import { Button, buttonVariants } from '@/components/ui/button'
import { useProject } from '@/features/projects/hooks'
import { describeWorkspaceError } from '@/features/workspaces/errorMessages'
import { useWorkspaceDetail } from '@/features/workspaces/hooks'
import { isApiError } from '@/lib/api/errors'
import { cn } from '@/lib/utils'
import { BOARD_COLUMN_LIMIT, TASK_STATUSES_ORDER, type Task, type TaskStatus } from '../api'
import {
  findTask,
  targetAtIndex,
  targetDown,
  targetToColumn,
  targetUp,
  type Columns,
  type MoveTarget,
} from '../boardMoves'
import { describeTaskError } from '../errorMessages'
import { useBoard, useMoveTask } from '../hooks'
import { formatDueDate, STATUS_LABELS, todayLocal } from '../labels'
import { canEditTasks } from '../permissions'

const SELECT_CLASS =
  'h-8 w-full rounded-md border border-input bg-transparent px-2 text-xs shadow-xs focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none dark:bg-input/30'

// Bảng Kanban của một dự án: ba cột theo trạng thái, kéo thả hoặc dùng nút/ô chọn trên từng thẻ (bàn phím, màn hình cảm ứng).
export function BoardPage() {
  const { workspaceId = '', projectId = '' } = useParams()
  const workspace = useWorkspaceDetail(workspaceId)
  const project = useProject(workspaceId, projectId)
  const board = useBoard(workspaceId, projectId)
  const move = useMoveTask(workspaceId, projectId)
  const [dragId, setDragId] = useState<string | null>(null)

  if (workspace.isPending || project.isPending || board.loading) return <LoadingState message="Đang tải bảng công việc…" />

  const notFound = [workspace.error, project.error].some(error => isApiError(error, 'NOT_FOUND') || isApiError(error, 'VALIDATION_ERROR'))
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
  if (!workspace.data || !project.data || !board.columns) {
    const failed = workspace.isError && !workspace.data ? workspace.error : project.isError && !project.data ? project.error : board.error
    return (
      <ErrorState
        title="Không tải được bảng công việc"
        description={workspace.isError && !workspace.data ? describeWorkspaceError(failed, 'load') : describeTaskError(failed, 'load')}
        onRetry={() => {
          void workspace.refetch()
          void project.refetch()
          board.refetch()
        }}
      />
    )
  }

  const columns = board.columns
  // Kéo được khi: không phải viewer, nhóm và dự án chưa lưu trữ, và không có thao tác kéo đang chờ server.
  const editable = canEditTasks(workspace.data) && project.data.archivedAt === null && !project.data.effectiveArchived
  const interactive = editable && !move.isPending

  function run(task: Task, target: MoveTarget | null) {
    if (!target || move.isPending) return
    move.mutate({ task, target })
  }

  return (
    <section className="space-y-6" aria-labelledby="board-heading">
      <div className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <Link to={`/workspaces/${workspaceId}/projects/${projectId}`} className={cn(buttonVariants({ variant: 'outline' }))}>
            Về dự án
          </Link>
        </div>
        <p className="text-sm text-muted-foreground">Nhóm {workspace.data.name}</p>
        <h1 id="board-heading" className="text-3xl font-semibold tracking-tight">Bảng: {project.data.name}</h1>
        {!editable && (
          <p role="status" className="rounded-md border bg-muted/50 p-3 text-sm">
            {workspace.data.role === 'viewer'
              ? 'Bạn có vai trò “Người xem” nên chỉ xem được bảng.'
              : 'Nhóm hoặc dự án đã được lưu trữ nên bảng chỉ để xem.'}
          </p>
        )}
        {move.isError && (
          <p role="alert" className="text-sm text-destructive">{describeBoardError(move.error)}</p>
        )}
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        {TASK_STATUSES_ORDER.map(status => (
          <BoardColumn
            key={status}
            status={status}
            columns={columns}
            total={board.totals[status]}
            workspaceId={workspaceId}
            editable={interactive}
            dragId={dragId}
            onDragStart={setDragId}
            onDragEnd={() => setDragId(null)}
            onMove={run}
          />
        ))}
      </div>
    </section>
  )
}

function describeBoardError(error: unknown): string {
  // Điểm neo không còn trong cột cũng là VERSION_CONFLICT: bảng đã được tải lại, người dùng chỉ cần thử lại.
  if (isApiError(error, 'VERSION_CONFLICT')) return 'Bảng vừa được người khác thay đổi nên thao tác không thực hiện được. Bảng đã được tải lại, hãy thử lại.'
  return describeTaskError(error, 'update')
}

type ColumnProps = {
  status: TaskStatus
  columns: Columns
  total: number
  workspaceId: string
  editable: boolean
  dragId: string | null
  onDragStart: (id: string) => void
  onDragEnd: () => void
  onMove: (task: Task, target: MoveTarget | null) => void
}

function BoardColumn({ status, columns, total, workspaceId, editable, dragId, onDragStart, onDragEnd, onMove }: ColumnProps) {
  const tasks = columns[status]
  const headingId = `column-${status}`

  // Thả vào cột (khoảng trống hoặc thẻ): index = vị trí chèn trong cột đích.
  function drop(index: number) {
    if (!dragId) return
    const found = findTask(columns, dragId)
    if (found) onMove(found.task, targetAtIndex(columns, dragId, status, index))
    onDragEnd()
  }

  return (
    <section
      aria-labelledby={headingId}
      className="space-y-3 rounded-lg border bg-muted/30 p-3"
      onDragOver={event => {
        if (editable && dragId) event.preventDefault()
      }}
      onDrop={event => {
        event.preventDefault()
        drop(tasks.length)
      }}
    >
      <h2 id={headingId} className="flex items-center justify-between text-sm font-medium">
        <span>{STATUS_LABELS[status]}</span>
        <span className="text-muted-foreground" aria-label={`${total} công việc`}>{total}</span>
      </h2>
      {tasks.length === 0 ? (
        <p className="rounded-md border border-dashed p-4 text-center text-xs text-muted-foreground">Chưa có công việc</p>
      ) : (
        <ul className="space-y-2" aria-label={`Cột ${STATUS_LABELS[status]}`}>
          {tasks.map((task, index) => (
            <li
              key={task.id}
              draggable={editable}
              onDragStart={event => {
                event.dataTransfer.setData('text/plain', task.id)
                event.dataTransfer.effectAllowed = 'move'
                onDragStart(task.id)
              }}
              onDragEnd={onDragEnd}
              onDragOver={event => {
                if (editable && dragId) event.preventDefault()
              }}
              onDrop={event => {
                // Thả lên một thẻ = chèn vào vị trí của thẻ đó (đẩy nó xuống).
                event.preventDefault()
                event.stopPropagation()
                drop(index)
              }}
              className={cn('space-y-2 rounded-md border bg-background p-3 shadow-xs', dragId === task.id && 'opacity-50')}
            >
              <BoardCard task={task} workspaceId={workspaceId} />
              {editable && (
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    aria-label={`Đưa “${task.title}” lên trên`}
                    disabled={index === 0}
                    onClick={() => onMove(task, targetUp(columns, task.id))}
                  >
                    Lên
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    aria-label={`Đưa “${task.title}” xuống dưới`}
                    disabled={index === tasks.length - 1}
                    onClick={() => onMove(task, targetDown(columns, task.id))}
                  >
                    Xuống
                  </Button>
                  <select
                    className={cn(SELECT_CLASS, 'w-auto flex-1')}
                    aria-label={`Chuyển “${task.title}” sang cột`}
                    value={status}
                    onChange={event => {
                      const next = event.target.value as TaskStatus
                      if (next !== status) onMove(task, targetToColumn(columns, task.id, next))
                    }}
                  >
                    {TASK_STATUSES_ORDER.map(value => (
                      <option key={value} value={value}>{STATUS_LABELS[value]}</option>
                    ))}
                  </select>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {total > BOARD_COLUMN_LIMIT && (
        <p className="text-xs text-muted-foreground">Chỉ hiện {BOARD_COLUMN_LIMIT} công việc đầu của cột này.</p>
      )}
    </section>
  )
}

function BoardCard({ task, workspaceId }: { task: Task; workspaceId: string }) {
  const overdue = task.dueDate !== null && task.dueDate < todayLocal() && task.status !== 'done'
  return (
    <div className="space-y-1">
      <Link to={`/workspaces/${workspaceId}/tasks/${task.id}`} className="font-medium underline-offset-4 hover:underline">
        {task.title}
      </Link>
      <p className="break-words text-xs text-muted-foreground">
        {task.assignee ? `Giao cho ${task.assignee.email}` : 'Chưa giao'}
        {task.dueDate && <> · Hạn {formatDueDate(task.dueDate)}</>}
        {overdue && <span className="ml-1 font-medium text-destructive">Quá hạn</span>}
      </p>
    </div>
  )
}
