import { sql } from 'drizzle-orm'
import { check, index, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'
import { users } from './users.js'
import { workspaces } from './workspaces.js'

// Theo docs/DU-LIEU.md mục 7.5–7.6. Không có FK từ email sang users: lúc mời, người nhận có thể chưa có tài khoản.
export const INVITATION_ROLES = ['admin', 'member', 'viewer'] as const
export type InvitationRole = (typeof INVITATION_ROLES)[number]

export const INVITATION_STATUSES = ['pending', 'accepted', 'revoked', 'expired'] as const
export type InvitationStatus = (typeof INVITATION_STATUSES)[number]

export const invitations = pgTable(
  'invitations',
  {
    id: uuid('id').primaryKey(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'restrict' }),
    // Đã chuẩn hóa (chữ thường, không khoảng trắng đầu/cuối) trước khi lưu, cùng quy tắc với users.email.
    email: text('email').notNull(),
    // Không có 'owner': chuyển quyền sở hữu chỉ qua route riêng, không qua lời mời.
    role: text('role').$type<InvitationRole>().notNull(),
    invitedBy: uuid('invited_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    // Chỉ lưu SHA-256 của token. Token gốc chỉ trả MỘT LẦN lúc tạo, không đọc ngược được từ database.
    tokenHash: text('token_hash').notNull().unique(),
    status: text('status').$type<InvitationStatus>().notNull().default('pending'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    // NULL khi còn chờ; có giá trị khi đã nhận / thu hồi / hết hạn.
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    acceptedBy: uuid('accepted_by').references(() => users.id, { onDelete: 'restrict' }),
  },
  table => [
    check('invitations_email_length', sql`char_length(${table.email}) between 1 and 254`),
    check('invitations_email_normalized', sql`${table.email} = lower(btrim(${table.email}))`),
    check('invitations_role_valid', sql`${table.role} in ('admin', 'member', 'viewer')`),
    check('invitations_token_hash_format', sql`${table.tokenHash} ~ '^[0-9a-f]{64}$'`),
    check('invitations_status_valid', sql`${table.status} in ('pending', 'accepted', 'revoked', 'expired')`),
    check('invitations_expires_after_created', sql`${table.expiresAt} > ${table.createdAt}`),
    // Còn chờ khi và chỉ khi chưa có resolved_at; đã nhận khi và chỉ khi có accepted_by.
    check('invitations_pending_iff_unresolved', sql`(${table.status} = 'pending') = (${table.resolvedAt} is null)`),
    check('invitations_accepted_iff_accepted_by', sql`(${table.status} = 'accepted') = (${table.acceptedBy} is not null)`),
    check('invitations_resolved_after_created', sql`${table.resolvedAt} is null or ${table.resolvedAt} >= ${table.createdAt}`),
    check(
      'invitations_accepted_before_expiry',
      sql`${table.status} <> 'accepted' or ${table.resolvedAt} < ${table.expiresAt}`,
    ),
    // Tối đa MỘT lời mời đang chờ cho mỗi (nhóm, email), kể cả lời mời quá hạn chưa được dọn.
    // Không đặt now() vào điều kiện: thời gian trôi không tự đổi trạng thái (docs/DU-LIEU.md mục 7.6).
    uniqueIndex('invitations_one_pending_per_email')
      .on(table.workspaceId, table.email)
      .where(sql`${table.status} = 'pending'`),
    // Danh sách lời mời của một nhóm, mới nhất trước.
    index('invitations_workspace_created_idx').on(table.workspaceId, table.createdAt.desc(), table.id.desc()),
    // Tìm lời mời chờ đã quá hạn để dọn.
    index('invitations_pending_expires_idx').on(table.expiresAt).where(sql`${table.status} = 'pending'`),
  ],
)

export type Invitation = typeof invitations.$inferSelect
export type NewInvitation = typeof invitations.$inferInsert
