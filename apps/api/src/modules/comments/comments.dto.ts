import type { TaskComment } from '@teamboard/contracts'
import type { CommentRow } from './comments.repository.js'

export function toComment(row: CommentRow): TaskComment {
  return {
    id: row.id,
    taskId: row.taskId,
    author: { id: row.authorId, email: row.authorEmail },
    body: row.body,
    editedAt: row.editedAt ? row.editedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  }
}
