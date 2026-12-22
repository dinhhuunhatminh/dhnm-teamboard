import type { Workspace, WorkspaceRole } from '../../db/schema/index.js'

// Hình dạng công khai theo docs/API.md mục 3. role luôn là role của NGƯỜI ĐANG GỌI trong nhóm đó.
export type WorkspacePublic = {
  id: string
  name: string
  role: WorkspaceRole
  archivedAt: string | null
  createdAt: string
  updatedAt: string
}

export function toWorkspacePublic(workspace: Workspace, role: WorkspaceRole): WorkspacePublic {
  return {
    id: workspace.id,
    name: workspace.name,
    role,
    archivedAt: workspace.archivedAt ? workspace.archivedAt.toISOString() : null,
    createdAt: workspace.createdAt.toISOString(),
    updatedAt: workspace.updatedAt.toISOString(),
  }
}

export type PageMeta = { page: number; limit: number; total: number; totalPages: number }
