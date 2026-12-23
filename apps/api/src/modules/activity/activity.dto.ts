import type { ActivityDetails, ActivityItem, ActivityType } from '@teamboard/contracts'
import type { ActivityRow } from './activity.repository.js'

export function toActivity(row: ActivityRow): ActivityItem {
  return {
    id: row.id,
    type: row.type as ActivityType,
    actor: { id: row.actorId, email: row.actorEmail },
    taskId: row.taskId,
    taskTitle: row.taskTitle,
    details: row.details as ActivityDetails,
    createdAt: row.createdAt.toISOString(),
  }
}
