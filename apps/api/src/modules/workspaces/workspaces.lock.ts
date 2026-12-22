import type { Db } from '../../db/client.js'
import type { Workspace, WorkspaceRole } from '../../db/schema/index.js'
import { withTransaction, type Tx } from '../../db/transaction.js'
import { ApiError } from '../../lib/api-error.js'
import { findMembershipRole, lockWorkspace } from './workspaces.repository.js'

// Khung chung cho MỌI thay đổi vào một nhóm đã tồn tại (docs/TRANSACTION.md mục 2.2):
//   1. Khóa dòng nhóm trước: các thay đổi cùng nhóm chạy lần lượt, nhóm khác không bị chậm.
//   2. SAU KHI có khóa mới đọc quyền của người gọi: nếu trong lúc chờ khóa mà quyền của họ vừa bị đổi hay xóa
//      thì thấy ngay, không dựa vào quyền đã đọc ở middleware từ trước.
//   3. Không có nhóm hoặc không có membership đều là cùng một 404, để không lộ nhóm nào tồn tại.
export type LockedContext = { workspace: Workspace; role: WorkspaceRole }

export function withWorkspaceLock<T>(
  db: Db,
  input: { userId: string; workspaceId: string },
  work: (tx: Tx, context: LockedContext) => Promise<T>,
): Promise<T> {
  return withTransaction(db, async tx => {
    const workspace = await lockWorkspace(tx, input.workspaceId)
    const role = workspace ? await findMembershipRole(tx, input.workspaceId, input.userId) : null
    if (!workspace || !role) throw new ApiError('NOT_FOUND')
    return work(tx, { workspace, role })
  })
}
