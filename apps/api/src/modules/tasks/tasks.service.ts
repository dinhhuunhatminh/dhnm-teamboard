import { sql } from 'drizzle-orm'
import type { Db } from '../../db/client.js'
import type { TaskStatus } from '../../db/schema/index.js'
import type { Tx } from '../../db/transaction.js'
import { ApiError } from '../../lib/api-error.js'
import { notify } from '../notifications/notifications.service.js'
import { findProject } from '../projects/projects.repository.js'
import { recordActivity, recordTaskChanges } from '../activity/activity.service.js'
import { withWorkspaceLock } from '../workspaces/workspaces.lock.js'
import { findMembershipRole, findWorkspaceForUser } from '../workspaces/workspaces.repository.js'
import { computePosition, bottomPosition, rebalanced } from './tasks.position.js'
import {
  findTask,
  insertTask,
  listColumn,
  listTasks as listTaskRows,
  setPositions,
  updateTask,
  type TaskRow,
} from './tasks.repository.js'
import type { ListTasksQuery } from './tasks.schemas.js'

// Quyền (docs/API.md mục 11): đọc = mọi thành viên; tạo/sửa/lưu trữ/khôi phục = "writer" (owner, admin, member).
// Viewer chỉ xem. Thứ tự kiểm lỗi (docs/API.md mục 4): nhóm/membership (404) → quyền (403) → project/task (404) →
// nhóm lưu trữ (409) → project lưu trữ (409) → task lưu trữ / trạng thái riêng (409) → version (409) → assignee (400).
const INT_MAX = 2_147_483_647
const isWriter = (role: string) => role === 'owner' || role === 'admin' || role === 'member'

export async function listWorkspaceTasks(
  db: Db,
  input: { userId: string; workspaceId: string; projectId?: string; query: ListTasksQuery },
) {
  // Không có membership và nhóm không tồn tại cho cùng một 404.
  if (!(await findWorkspaceForUser(db, input.workspaceId, input.userId))) throw new ApiError('NOT_FOUND')
  // Danh sách theo project: project phải thuộc đúng nhóm, nếu không là 404 (không lộ project của nhóm khác).
  if (input.projectId && !(await findProject(db, input.workspaceId, input.projectId))) throw new ApiError('NOT_FOUND')
  return listTaskRows(db, input)
}

export async function getTask(db: Db, userId: string, workspaceId: string, taskId: string): Promise<TaskRow> {
  if (!(await findWorkspaceForUser(db, workspaceId, userId))) throw new ApiError('NOT_FOUND')
  const task = await findTask(db, workspaceId, taskId)
  if (!task) throw new ApiError('NOT_FOUND')
  return task
}

// Assignee phải là thành viên CÙNG nhóm và là writer. FK chỉ chứng minh có tham gia nhóm, không chứng minh vai trò
// khác viewer. Lỗi dùng chung một mã cho "không phải thành viên", "là viewer" và "không tồn tại" để không tiết lộ
// tài khoản ngoài nhóm có tồn tại hay không.
async function assertAssignable(tx: Tx, workspaceId: string, assigneeUserId: string | null | undefined) {
  if (!assigneeUserId) return
  const role = await findMembershipRole(tx, workspaceId, assigneeUserId)
  if (!role || !isWriter(role)) throw new ApiError('ASSIGNEE_INVALID')
}

export function createTask(
  db: Db,
  input: {
    userId: string
    workspaceId: string
    projectId: string
    title: string
    description: string
    status: TaskStatus
    assigneeUserId: string | null
    dueDate: string | null
  },
): Promise<TaskRow> {
  return withWorkspaceLock(db, input, async (tx, { workspace, role }) => {
    if (!isWriter(role)) throw new ApiError('FORBIDDEN')
    // Workspace của task lấy từ project đã xác minh, không tin giá trị client gửi.
    const project = await findProject(tx, input.workspaceId, input.projectId, { lock: true })
    if (!project) throw new ApiError('NOT_FOUND')
    if (workspace.archivedAt) throw new ApiError('WORKSPACE_ARCHIVED')
    if (project.archivedAt) throw new ApiError('PROJECT_ARCHIVED')
    await assertAssignable(tx, input.workspaceId, input.assigneeUserId)

    const id = await insertTask(tx, {
      workspaceId: project.workspaceId,
      projectId: project.id,
      title: input.title,
      description: input.description,
      status: input.status,
      createdBy: input.userId,
      assigneeUserId: input.assigneeUserId,
      dueDate: input.dueDate,
    })
    await recordActivity(tx, { workspaceId: input.workspaceId, taskId: id, actorId: input.userId, type: 'task_created', details: { title: input.title } })
    // Tạo việc đã giao sẵn cho ai đó: báo cho người đó.
    await notify(tx, {
      type: 'task_assigned',
      actorId: input.userId,
      workspaceId: input.workspaceId,
      taskId: id,
      recipientIds: [input.assigneeUserId],
    })
    return (await findTask(tx, input.workspaceId, id))!
  })
}

type Change =
  | {
      kind: 'update'
      title?: string | undefined
      description?: string | undefined
      status?: TaskStatus | undefined
      assigneeUserId?: string | null | undefined
      dueDate?: string | null | undefined
    }
  | { kind: 'move'; status: TaskStatus; afterTaskId: string | null }
  | { kind: 'archive' }
  | { kind: 'restore' }

// Khung chung cho sửa / lưu trữ / khôi phục: cùng khóa nhóm, cùng kiểm cha, cùng kiểm version, cùng cách ghi.
function mutateTask(
  db: Db,
  input: { userId: string; workspaceId: string; taskId: string; version: number; change: Change },
): Promise<TaskRow> {
  return withWorkspaceLock(db, input, async (tx, { workspace, role }) => {
    if (!isWriter(role)) throw new ApiError('FORBIDDEN')

    // Khóa dòng task sau khóa nhóm (thứ tự nhóm → project → task theo docs/TRANSACTION.md mục 2).
    const task = await findTask(tx, input.workspaceId, input.taskId, { lock: true })
    if (!task) throw new ApiError('NOT_FOUND')

    // Cha lưu trữ chặn mọi thao tác, kể cả khôi phục: phải xử lý cha trước.
    if (workspace.archivedAt) throw new ApiError('WORKSPACE_ARCHIVED')
    if (task.projectArchivedAt) throw new ApiError('PROJECT_ARCHIVED')

    const { change } = input
    if (change.kind === 'archive' && task.archivedAt) throw new ApiError('ALREADY_ARCHIVED')
    if (change.kind === 'restore' && !task.archivedAt) throw new ApiError('NOT_ARCHIVED')
    if ((change.kind === 'update' || change.kind === 'move') && task.archivedAt) throw new ApiError('TASK_ARCHIVED')

    // Version khác là xung đột: không tự gộp, không tự thử lại bằng version mới.
    if (task.version !== input.version) throw new ApiError('VERSION_CONFLICT')
    // Không để version tràn integer và không reset âm thầm: rollback, báo lỗi hệ thống.
    if (task.version >= INT_MAX) throw new ApiError('INTERNAL_ERROR')

    const changes: Parameters<typeof updateTask>[1]['changes'] = {}
    if (change.kind === 'update') {
      // Assignee sau khi sửa (giá trị mới hoặc giữ nguyên) phải còn hợp lệ theo trạng thái HIỆN TẠI của nhóm.
      const nextAssignee = change.assigneeUserId !== undefined ? change.assigneeUserId : task.assigneeUserId
      await assertAssignable(tx, input.workspaceId, nextAssignee)
      if (change.title !== undefined) changes.title = change.title
      if (change.description !== undefined) changes.description = change.description
      if (change.status !== undefined) {
        changes.status = change.status
        // Đổi cột bằng form sửa: thẻ xuống cuối cột mới (đổi sang chính cột đang ở thì giữ nguyên chỗ).
        if (change.status !== task.status) {
          changes.position = bottomPosition(await listColumn(tx, input.workspaceId, task.projectId, change.status, task.id))
        }
      }
      if (change.assigneeUserId !== undefined) changes.assigneeUserId = change.assigneeUserId
      if (change.dueDate !== undefined) changes.dueDate = change.dueDate
    } else if (change.kind === 'move') {
      changes.status = change.status
      changes.position = await resolveMovePosition(tx, input.workspaceId, task, change.status, change.afterTaskId)
    } else if (change.kind === 'archive') {
      changes.archivedAt = sql`now()`
    } else {
      changes.archivedAt = null
    }

    // Giao cho người MỚI (khác người đang được giao) thì báo cho họ; bỏ giao hoặc giữ nguyên thì không báo.
    const newAssignee =
      change.kind === 'update' && change.assigneeUserId && change.assigneeUserId !== task.assigneeUserId
        ? change.assigneeUserId
        : null

    const ok = await updateTask(tx, {
      workspaceId: input.workspaceId,
      taskId: input.taskId,
      expectedVersion: input.version,
      changes,
    })
    if (!ok) throw new ApiError('VERSION_CONFLICT')
    if (newAssignee) {
      await notify(tx, {
        type: 'task_assigned',
        actorId: input.userId,
        workspaceId: input.workspaceId,
        taskId: input.taskId,
        recipientIds: [newAssignee],
      })
    }
    const updated = (await findTask(tx, input.workspaceId, input.taskId))!
    // Nhật ký: mỗi trường thật sự đổi một dòng; kéo thả trong cùng cột (chỉ đổi vị trí) không ghi gì.
    if (change.kind === 'archive' || change.kind === 'restore') {
      await recordActivity(tx, {
        workspaceId: input.workspaceId,
        taskId: input.taskId,
        actorId: input.userId,
        type: change.kind === 'archive' ? 'task_archived' : 'task_restored',
      })
    } else {
      await recordTaskChanges(tx, input.userId, task, updated)
    }
    return updated
  })
}

// Tính vị trí mới trong cột đích. Thẻ đứng trước không còn trong cột = giao diện đã cũ (người khác vừa kéo): 409.
async function resolveMovePosition(
  tx: Tx,
  workspaceId: string,
  task: TaskRow,
  status: TaskStatus,
  afterTaskId: string | null,
): Promise<number> {
  let column = await listColumn(tx, workspaceId, task.projectId, status, task.id)
  let result = computePosition(column, afterTaskId)
  if (result.kind === 'rebalance') {
    column = rebalanced(column)
    await setPositions(tx, column)
    result = computePosition(column, afterTaskId)
  }
  if (result.kind !== 'ok') throw new ApiError('VERSION_CONFLICT')
  return result.position
}

export const moveTask = (
  db: Db,
  input: { userId: string; workspaceId: string; taskId: string; version: number; status: TaskStatus; afterTaskId: string | null },
) => {
  const { status, afterTaskId, ...rest } = input
  return mutateTask(db, { ...rest, change: { kind: 'move', status, afterTaskId } })
}

export const updateTaskDetails = (
  db: Db,
  input: { userId: string; workspaceId: string; taskId: string; version: number } & Omit<
    Extract<Change, { kind: 'update' }>,
    'kind'
  >,
) => {
  const { userId, workspaceId, taskId, version, ...fields } = input
  return mutateTask(db, { userId, workspaceId, taskId, version, change: { kind: 'update', ...fields } })
}

export const archiveTask = (db: Db, input: { userId: string; workspaceId: string; taskId: string; version: number }) =>
  mutateTask(db, { ...input, change: { kind: 'archive' } })

export const restoreTask = (db: Db, input: { userId: string; workspaceId: string; taskId: string; version: number }) =>
  mutateTask(db, { ...input, change: { kind: 'restore' } })
