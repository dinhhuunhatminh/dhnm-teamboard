import type { Workspace as WorkspacePublic, WorkspaceRole } from '@teamboard/contracts'
import type { Workspace } from '../../db/schema/index.js'

// Hình dạng công khai (Workspace) khai báo ở packages/contracts theo docs/API.md mục 3.
// role luôn là role của NGƯỜI ĐANG GỌI trong nhóm đó.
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
