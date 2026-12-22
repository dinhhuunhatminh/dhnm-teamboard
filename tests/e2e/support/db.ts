import pg from 'pg'
import { resolveE2eDatabaseUrl } from './env.js'

// Gán vai trò trực tiếp vào database E2E. Chỉ dùng tạm cho tới khi có endpoint mời/đổi vai trò (mục 6 của kế hoạch):
// E2E cần người dùng có vai trò admin/member/viewer để kiểm giao diện theo quyền.
// resolveE2eDatabaseUrl chỉ chấp nhận database teamboard_e2e_test nên không thể lỡ tay ghi vào database khác.
export async function addMembership(workspaceId: string, email: string, role: 'admin' | 'member' | 'viewer') {
  const pool = new pg.Pool({ connectionString: resolveE2eDatabaseUrl(), max: 1 })
  try {
    const result = await pool.query(
      'INSERT INTO memberships (workspace_id, user_id, role) SELECT $1, id, $3 FROM users WHERE email = $2',
      [workspaceId, email, role],
    )
    if (result.rowCount !== 1) throw new Error(`Không tìm thấy người dùng ${email} để gán vai trò.`)
  } finally {
    await pool.end()
  }
}
