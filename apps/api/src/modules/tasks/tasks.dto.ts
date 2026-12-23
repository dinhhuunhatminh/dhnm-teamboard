import type { Task } from '@teamboard/contracts'
import type { TaskRow } from './tasks.repository.js'

export function toTask(row: TaskRow): Task {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    projectId: row.projectId,
    projectName: row.projectName,
    title: row.title,
    description: row.description,
    status: row.status,
    createdBy: { id: row.createdById, email: row.createdByEmail },
    assignee: row.assigneeUserId && row.assigneeEmail ? { id: row.assigneeUserId, email: row.assigneeEmail } : null,
    dueDate: row.dueDate,
    archivedAt: row.archivedAt ? row.archivedAt.toISOString() : null,
    // Hiệu lực lưu trữ: cờ riêng của task HOẶC project cha HOẶC nhóm cha.
    effectiveArchived: row.archivedAt !== null || row.projectArchivedAt !== null || row.workspaceArchivedAt !== null,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}
