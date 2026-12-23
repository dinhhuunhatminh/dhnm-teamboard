import type { Db } from '../../db/client.js'
import type { Tx } from '../../db/transaction.js'
import { ApiError } from '../../lib/api-error.js'
import { recordActivity } from '../activity/activity.service.js'
import { notify } from '../notifications/notifications.service.js'
import { findTask, type TaskRow } from '../tasks/tasks.repository.js'
import { withWorkspaceLock } from '../workspaces/workspaces.lock.js'
import { findWorkspaceForUser } from '../workspaces/workspaces.repository.js'
import {
  findComment,
  insertComment,
  listComments as listCommentRows,
  softDeleteComment,
  updateCommentBody,
  type CommentRow,
} from './comments.repository.js'

// Quyền (docs/MO-RONG.md mục 1): đọc = mọi thành viên; viết = owner/admin/member; sửa = chỉ tác giả (và vẫn phải là
// writer); xóa = tác giả hoặc owner/admin. Thứ tự lỗi: nhóm (404) → quyền vai trò (403) → task (404) → bình luận (404)
// → quyền theo tác giả (403) → nhóm/project/task lưu trữ (409).
const isWriter = (role: string) => role === 'owner' || role === 'admin' || role === 'member'
const isModerator = (role: string) => role === 'owner' || role === 'admin'

function assertWritable(workspaceArchived: boolean, task: TaskRow) {
  if (workspaceArchived) throw new ApiError('WORKSPACE_ARCHIVED')
  if (task.projectArchivedAt) throw new ApiError('PROJECT_ARCHIVED')
  if (task.archivedAt) throw new ApiError('TASK_ARCHIVED')
}

export async function listTaskComments(
  db: Db,
  input: { userId: string; workspaceId: string; taskId: string; page: number; limit: number },
) {
  if (!(await findWorkspaceForUser(db, input.workspaceId, input.userId))) throw new ApiError('NOT_FOUND')
  if (!(await findTask(db, input.workspaceId, input.taskId))) throw new ApiError('NOT_FOUND')
  return listCommentRows(db, input)
}

export function createComment(
  db: Db,
  input: { userId: string; workspaceId: string; taskId: string; body: string },
): Promise<CommentRow> {
  return withWorkspaceLock(db, input, async (tx, { workspace, role }) => {
    if (!isWriter(role)) throw new ApiError('FORBIDDEN')
    const task = await findTask(tx, input.workspaceId, input.taskId)
    if (!task) throw new ApiError('NOT_FOUND')
    assertWritable(workspace.archivedAt !== null, task)
    const id = await insertComment(tx, { taskId: task.id, authorId: input.userId, body: input.body })
    await recordActivity(tx, { workspaceId: task.workspaceId, taskId: task.id, actorId: input.userId, type: 'comment_added' })
    await afterCommentCreated(tx, task, input.userId)
    return (await findComment(tx, input.workspaceId, task.id, id))!
  })
}

// Bình luận mới báo cho người được giao và người tạo công việc (trừ chính tác giả bình luận).
async function afterCommentCreated(tx: Tx, task: TaskRow, authorId: string): Promise<void> {
  await notify(tx, {
    type: 'comment_added',
    actorId: authorId,
    workspaceId: task.workspaceId,
    taskId: task.id,
    recipientIds: [task.assigneeUserId, task.createdById],
  })
}

export function updateComment(
  db: Db,
  input: { userId: string; workspaceId: string; taskId: string; commentId: string; body: string },
): Promise<CommentRow> {
  return withWorkspaceLock(db, input, async (tx, { workspace, role }) => {
    if (!isWriter(role)) throw new ApiError('FORBIDDEN')
    const task = await findTask(tx, input.workspaceId, input.taskId)
    if (!task) throw new ApiError('NOT_FOUND')
    const comment = await findComment(tx, input.workspaceId, input.taskId, input.commentId)
    if (!comment) throw new ApiError('NOT_FOUND')
    // Chỉ tác giả được sửa, kể cả owner/admin (họ chỉ được xóa, không được "nói thay" người khác).
    if (comment.authorId !== input.userId) throw new ApiError('FORBIDDEN')
    assertWritable(workspace.archivedAt !== null, task)
    await updateCommentBody(tx, comment.id, input.body)
    return (await findComment(tx, input.workspaceId, input.taskId, comment.id))!
  })
}

export function deleteComment(
  db: Db,
  input: { userId: string; workspaceId: string; taskId: string; commentId: string },
): Promise<void> {
  return withWorkspaceLock(db, input, async (tx, { workspace, role }) => {
    const task = await findTask(tx, input.workspaceId, input.taskId)
    if (!task) throw new ApiError('NOT_FOUND')
    const comment = await findComment(tx, input.workspaceId, input.taskId, input.commentId)
    if (!comment) throw new ApiError('NOT_FOUND')
    const own = comment.authorId === input.userId && isWriter(role)
    if (!own && !isModerator(role)) throw new ApiError('FORBIDDEN')
    assertWritable(workspace.archivedAt !== null, task)
    await softDeleteComment(tx, comment.id)
  })
}
