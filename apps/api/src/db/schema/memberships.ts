import type { WorkspaceRole as ContractRole } from '@teamboard/contracts'
import { sql } from 'drizzle-orm'
import { check, index, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'
import { users } from './users.js'
import { workspaces } from './workspaces.js'

// Theo docs/DU-LIEU.md mục 6.5–6.6. Role nằm ở đây, KHÔNG có owner_id trong workspaces
// để chỉ có một nguồn sự thật về "ai là owner".
export const WORKSPACE_ROLES = ['owner', 'admin', 'member', 'viewer'] as const
export type WorkspaceRole = (typeof WORKSPACE_ROLES)[number]

// Lớp database giữ danh sách riêng (drizzle-kit nạp file này mà không biên dịch gói contracts), nhưng kiểu phải
// KHỚP với hợp đồng API ở packages/contracts. Hai danh sách lệch nhau thì dòng dưới đây báo lỗi biên dịch.
const _rolesMatchContract: [WorkspaceRole] extends [ContractRole] ? ([ContractRole] extends [WorkspaceRole] ? true : never) : never = true
void _rolesMatchContract

export const memberships = pgTable(
  'memberships',
  {
    // RESTRICT: MVP không xóa cứng workspace/user; không mặc định CASCADE để khỏi mất dữ liệu công việc.
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'restrict' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    // text + CHECK thay vì PostgreSQL enum: danh sách role hiện rõ trong migration. Không có default,
    // backend phải chọn role rõ ràng. Zod phải dùng cùng danh sách WORKSPACE_ROLES.
    role: text('role').$type<WorkspaceRole>().notNull(),
    joinedAt: timestamp('joined_at', { withTimezone: true }).notNull().defaultNow(),
  },
  table => [
    // Khóa chính ghép: chống trùng thành viên, đồng thời là index tra "user này có quyền gì trong nhóm này".
    primaryKey({ columns: [table.workspaceId, table.userId] }),
    check('memberships_role_valid', sql`${table.role} in ('owner', 'admin', 'member', 'viewer')`),
    // Tra "các nhóm user này tham gia" (PK chỉ bắt đầu bằng workspace_id nên không phục vụ được truy vấn này).
    index('memberships_user_id_workspace_id_idx').on(table.userId, table.workspaceId),
    // Mỗi nhóm có TỐI ĐA một owner. Index này không bảo đảm "ít nhất một": phần đó do transaction nghiệp vụ giữ.
    uniqueIndex('memberships_one_owner_per_workspace')
      .on(table.workspaceId)
      .where(sql`${table.role} = 'owner'`),
  ],
)

export type Membership = typeof memberships.$inferSelect
export type NewMembership = typeof memberships.$inferInsert
