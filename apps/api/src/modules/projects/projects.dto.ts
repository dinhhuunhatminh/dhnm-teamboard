import type { Project } from '@teamboard/contracts'
import type { ProjectRow } from './projects.repository.js'

export function toProject(row: ProjectRow): Project {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    name: row.name,
    description: row.description,
    createdBy: { id: row.createdById, email: row.createdByEmail },
    archivedAt: row.archivedAt ? row.archivedAt.toISOString() : null,
    effectiveArchived: row.archivedAt !== null || row.workspaceArchivedAt !== null,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}
