import type { Db } from '../../db/client.js'
import type { Tx } from '../../db/transaction.js'
import { ApiError } from '../../lib/api-error.js'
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
    await afterCommentCreated(tx, task, input.userId, id)
    return (await findComment(tx, input.workspaceId, task.id, id))!
  })
}

// Điểm móc cho thông báo (docs/MO-RONG.md mục 3); gắn ở bước thông báo.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
async function afterCommentCreated(_tx: Tx, _task: TaskRow, _authorId: string, _commentId: string): Promise<void> {}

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
