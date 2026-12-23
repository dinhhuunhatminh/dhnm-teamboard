import type { AppNotification } from '@teamboard/contracts'
import type { NotificationRow } from './notifications.repository.js'

export function toNotification(row: NotificationRow): AppNotification {
  return {
    id: row.id,
    type: row.type,
    workspaceId: row.workspaceId,
    taskId: row.taskId,
    taskTitle: row.taskTitle,
    projectId: row.projectId,
    projectName: row.projectName,
    actor: { id: row.actorId, email: row.actorEmail },
    readAt: row.readAt ? row.readAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  }
}
