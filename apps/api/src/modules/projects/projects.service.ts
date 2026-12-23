import { sql } from 'drizzle-orm'
import type { Db } from '../../db/client.js'
import { ApiError } from '../../lib/api-error.js'
import { withWorkspaceLock } from '../workspaces/workspaces.lock.js'
import { findWorkspaceForUser } from '../workspaces/workspaces.repository.js'
import {
  findProject,
  insertProject,
  listProjects as listProjectRows,
  updateProject,
  type ProjectRow,
} from './projects.repository.js'
import type { ListProjectsQuery } from './projects.schemas.js'

// Quyền (docs/API.md mục 10): đọc = mọi thành viên; tạo/sửa/lưu trữ/khôi phục = owner hoặc admin.
// Thứ tự kiểm lỗi: nhóm/membership (404) → quyền (403) → project (404) → trạng thái cha/riêng (409) → version (409) → ghi.
const INT_MAX = 2_147_483_647

export async function listWorkspaceProjects(db: Db, userId: string, workspaceId: string, query: ListProjectsQuery) {
  // Không có membership và nhóm không tồn tại cho cùng một 404.
  if (!(await findWorkspaceForUser(db, workspaceId, userId))) throw new ApiError('NOT_FOUND')
  return listProjectRows(db, workspaceId, query)
}

export async function getProject(db: Db, userId: string, workspaceId: string, projectId: string): Promise<ProjectRow> {
  if (!(await findWorkspaceForUser(db, workspaceId, userId))) throw new ApiError('NOT_FOUND')
  const project = await findProject(db, workspaceId, projectId)
  if (!project) throw new ApiError('NOT_FOUND')
  return project
}

export function createProject(
  db: Db,
  input: { userId: string; workspaceId: string; name: string; description: string },
): Promise<ProjectRow> {
  return withWorkspaceLock(db, input, async (tx, { workspace, role }) => {
    if (role !== 'owner' && role !== 'admin') throw new ApiError('FORBIDDEN')
    if (workspace.archivedAt) throw new ApiError('WORKSPACE_ARCHIVED')
    const id = await insertProject(tx, {
      workspaceId: input.workspaceId,
      name: input.name,
      description: input.description,
      createdBy: input.userId,
    })
    return (await findProject(tx, input.workspaceId, id))!
  })
}

type Change = {
  name?: string | undefined
  description?: string | undefined
  archive?: 'archive' | 'restore' | undefined
}

// Khung chung cho sửa / lưu trữ / khôi phục: cùng khóa nhóm, cùng kiểm version, cùng cách ghi.
function mutateProject(
  db: Db,
  input: { userId: string; workspaceId: string; projectId: string; version: number; change: Change },
): Promise<ProjectRow> {
  return withWorkspaceLock(db, input, async (tx, { workspace, role }) => {
    if (role !== 'owner' && role !== 'admin') throw new ApiError('FORBIDDEN')

    // Khóa dòng project sau khóa nhóm (thứ tự nhóm → project theo docs/TRANSACTION.md mục 2).
    const project = await findProject(tx, input.workspaceId, input.projectId, { lock: true })
    if (!project) throw new ApiError('NOT_FOUND')

    if (workspace.archivedAt) throw new ApiError('WORKSPACE_ARCHIVED')
    const { archive } = input.change
    if (archive === 'archive' && project.archivedAt) throw new ApiError('ALREADY_ARCHIVED')
    if (archive === 'restore' && !project.archivedAt) throw new ApiError('NOT_ARCHIVED')
    // Sửa nội dung một project đang lưu trữ riêng bị chặn; phải khôi phục trước.
    if (!archive && project.archivedAt) throw new ApiError('PROJECT_ARCHIVED')

    // Version khác là xung đột: không tự gộp, không tự thử lại bằng version mới.
    if (project.version !== input.version) throw new ApiError('VERSION_CONFLICT')
    // Không để version tràn integer và không reset âm thầm: rollback, báo lỗi hệ thống.
    if (project.version >= INT_MAX) throw new ApiError('INTERNAL_ERROR')

    const changes: { name?: string; description?: string; archivedAt?: ReturnType<typeof sql> | null } = {}
    if (input.change.name !== undefined) changes.name = input.change.name
    if (input.change.description !== undefined) changes.description = input.change.description
    if (archive === 'archive') changes.archivedAt = sql`now()`
    if (archive === 'restore') changes.archivedAt = null

    const ok = await updateProject(tx, {
      workspaceId: input.workspaceId,
      projectId: input.projectId,
      expectedVersion: input.version,
      changes,
    })
    if (!ok) throw new ApiError('VERSION_CONFLICT')
    return (await findProject(tx, input.workspaceId, input.projectId))!
  })
}

export const updateProjectDetails = (
  db: Db,
  input: {
    userId: string
    workspaceId: string
    projectId: string
    version: number
    name?: string | undefined
    description?: string | undefined
  },
) => mutateProject(db, { ...input, change: { name: input.name, description: input.description } })

export const archiveProject = (
  db: Db,
  input: { userId: string; workspaceId: string; projectId: string; version: number },
) => mutateProject(db, { ...input, change: { archive: 'archive' } })

export const restoreProject = (
  db: Db,
  input: { userId: string; workspaceId: string; projectId: string; version: number },
) => mutateProject(db, { ...input, change: { archive: 'restore' } })
