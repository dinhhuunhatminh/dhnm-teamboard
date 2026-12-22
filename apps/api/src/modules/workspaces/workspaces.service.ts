import { sql } from 'drizzle-orm'
import type { Db } from '../../db/client.js'
import type { Workspace, WorkspaceRole } from '../../db/schema/index.js'
import { withTransaction, type Tx } from '../../db/transaction.js'
import { ApiError } from '../../lib/api-error.js'
import {
  findMembershipRole,
  findWorkspaceForUser,
  insertMembership,
  insertWorkspace,
  listWorkspacesForUser,
  lockWorkspace,
  updateWorkspace,
  type WorkspaceWithRole,
} from './workspaces.repository.js'
import type { ListWorkspacesQuery } from './workspaces.schemas.js'

// Quy tắc nghiệp vụ và phân quyền nằm ở đây (docs/API.md mục 8, docs/TRANSACTION.md mục 2–3).
// Route chỉ lo HTTP; repository chỉ lo SQL.

export async function listMyWorkspaces(db: Db, userId: string, query: ListWorkspacesQuery) {
  return listWorkspacesForUser(db, userId, query)
}

// Người gọi không có membership và nhóm không tồn tại đều thành cùng một 404 (không lộ nhóm có tồn tại).
export async function getMyWorkspace(db: Db, userId: string, workspaceId: string): Promise<WorkspaceWithRole> {
  const found = await findWorkspaceForUser(db, workspaceId, userId)
  if (!found) throw new ApiError('NOT_FOUND')
  return found
}

// Tạo nhóm: chưa có dòng workspace nào để khóa, nên tạo nhóm VÀ membership owner trong cùng một transaction.
// Một trong hai lỗi thì rollback cả hai, không bao giờ để lại nhóm không có owner.
export async function createWorkspace(db: Db, userId: string, name: string): Promise<WorkspaceWithRole> {
  return withTransaction(db, async tx => {
    const workspace = await insertWorkspace(tx, name)
    await insertMembership(tx, { workspaceId: workspace.id, userId, role: 'owner' })
    return { workspace, role: 'owner' as const }
  })
}

// Vai trò được phép: 'admin' nghĩa là owner hoặc admin (ký hiệu A trong docs/API.md), 'owner' chỉ owner (O).
type Requirement = 'admin' | 'owner'

function allows(role: WorkspaceRole, requirement: Requirement): boolean {
  return requirement === 'owner' ? role === 'owner' : role === 'owner' || role === 'admin'
}

// Khung chung cho mọi thay đổi vào một nhóm đã tồn tại (docs/TRANSACTION.md mục 2.2):
//   1. Khóa dòng nhóm trước: các thay đổi cùng nhóm chạy lần lượt.
//   2. SAU KHI có khóa mới đọc quyền: nếu trong lúc chờ người khác vừa đổi/xóa quyền của mình thì thấy ngay.
//   3. Thứ tự kiểm lỗi: không có membership (404) → thiếu quyền (403) → trạng thái nhóm (409) → mới ghi.
async function mutateWorkspace(
  db: Db,
  input: {
    userId: string
    workspaceId: string
    requires: Requirement
    // Kiểm trạng thái hiện tại của nhóm; ném ApiError nếu thao tác không hợp lệ.
    checkState: (workspace: Workspace) => void
    apply: (tx: Tx, workspace: Workspace) => Promise<Workspace>
  },
): Promise<WorkspaceWithRole> {
  return withTransaction(db, async tx => {
    const locked = await lockWorkspace(tx, input.workspaceId)
    const role = locked ? await findMembershipRole(tx, input.workspaceId, input.userId) : null
    if (!locked || !role) throw new ApiError('NOT_FOUND')

    if (!allows(role, input.requires)) throw new ApiError('FORBIDDEN')
    input.checkState(locked)

    const updated = await input.apply(tx, locked)
    return { workspace: updated, role }
  })
}

// Đổi tên: owner/admin, chỉ khi nhóm chưa lưu trữ.
export function renameWorkspace(db: Db, userId: string, workspaceId: string, name: string) {
  return mutateWorkspace(db, {
    userId,
    workspaceId,
    requires: 'admin',
    checkState: workspace => {
      if (workspace.archivedAt) throw new ApiError('WORKSPACE_ARCHIVED')
    },
    apply: (tx, workspace) => updateWorkspace(tx, workspace.id, { name }),
  })
}

// Lưu trữ thay cho xóa cứng: chỉ owner. Không động tới dữ liệu con; cha lưu trữ thì con bị chặn ghi ở các luồng sau.
export function archiveWorkspace(db: Db, userId: string, workspaceId: string) {
  return mutateWorkspace(db, {
    userId,
    workspaceId,
    requires: 'owner',
    checkState: workspace => {
      if (workspace.archivedAt) throw new ApiError('ALREADY_ARCHIVED')
    },
    // now() lấy từ database, cùng đồng hồ với created_at/updated_at.
    apply: (tx, workspace) => updateWorkspace(tx, workspace.id, { archivedAt: sql`now()` }),
  })
}

export function restoreWorkspace(db: Db, userId: string, workspaceId: string) {
  return mutateWorkspace(db, {
    userId,
    workspaceId,
    requires: 'owner',
    checkState: workspace => {
      if (!workspace.archivedAt) throw new ApiError('NOT_ARCHIVED')
    },
    apply: (tx, workspace) => updateWorkspace(tx, workspace.id, { archivedAt: null }),
  })
}
