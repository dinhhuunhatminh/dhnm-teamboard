// Vai trò trong một workspace (docs/DU-LIEU.md mục 6.5). Một nhóm có đúng một owner; owner nằm ở bảng memberships.
export const WORKSPACE_ROLES = ['owner', 'admin', 'member', 'viewer'] as const
export type WorkspaceRole = (typeof WORKSPACE_ROLES)[number]
