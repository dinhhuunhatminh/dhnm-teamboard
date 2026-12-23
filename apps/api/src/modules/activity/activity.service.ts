import type { Db } from '../../db/client.js'
import type { Tx } from '../../db/transaction.js'
import { ApiError } from '../../lib/api-error.js'
import { findTask, type TaskRow } from '../tasks/tasks.repository.js'
import { findWorkspaceForUser } from '../workspaces/workspaces.repository.js'
import { insertActivity, listTaskActivities, listWorkspaceActivities } from './activity.repository.js'

type Details = Record<string, string | null>

// Ghi một sự kiện ngay TRONG transaction của thao tác gây ra nó (giống notify): thao tác lỗi thì không có dòng nào.
export function recordActivity(
  tx: Tx,
  input: { workspaceId: string; taskId: string; actorId: string; type: string; details?: Details },
): Promise<void> {
  return insertActivity(tx, input)
}

// So sánh task trước và sau khi sửa, ghi MỘT sự kiện cho MỖI trường thật sự đổi (không ghi khi giá trị giữ nguyên).
// Chi tiết chỉ gồm giá trị ngắn; mô tả và tiêu đề đầy đủ không bị chép vào nhật ký.
export async function recordTaskChanges(tx: Tx, actorId: string, before: TaskRow, after: TaskRow): Promise<void> {
  const base = { workspaceId: after.workspaceId, taskId: after.id, actorId }
  if (before.title !== after.title) await recordActivity(tx, { ...base, type: 'title_changed' })
  if (before.description !== after.description) await recordActivity(tx, { ...base, type: 'description_changed' })
  if (before.status !== after.status) {
    await recordActivity(tx, { ...base, type: 'status_changed', details: { from: before.status, to: after.status } })
  }
  if (before.assigneeUserId !== after.assigneeUserId) {
    await recordActivity(tx, {
      ...base,
      type: 'assignee_changed',
      details: { from: before.assigneeEmail, to: after.assigneeEmail },
    })
  }
  if (before.dueDate !== after.dueDate) {
    await recordActivity(tx, { ...base, type: 'due_date_changed', details: { from: before.dueDate, to: after.dueDate } })
  }
}

// Mọi thành viên (kể cả viewer) xem được; người ngoài nhóm và task không thuộc nhóm đều là 404.
export async function listActivityOfTask(
  db: Db,
  input: { userId: string; workspaceId: string; taskId: string; page: number; limit: number },
) {
  if (!(await findWorkspaceForUser(db, input.workspaceId, input.userId))) throw new ApiError('NOT_FOUND')
  if (!(await findTask(db, input.workspaceId, input.taskId))) throw new ApiError('NOT_FOUND')
  return listTaskActivities(db, input)
}

export async function listActivityOfWorkspace(
  db: Db,
  input: { userId: string; workspaceId: string; page: number; limit: number },
) {
  if (!(await findWorkspaceForUser(db, input.workspaceId, input.userId))) throw new ApiError('NOT_FOUND')
  return listWorkspaceActivities(db, input)
}
