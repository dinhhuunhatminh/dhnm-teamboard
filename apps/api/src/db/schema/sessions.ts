import { sql } from 'drizzle-orm'
import { check, index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import { users } from './users.js'

// Theo docs/DU-LIEU.md mục 6.3 và docs/TRANSACTION.md mục 7.
// Mỗi lần đăng nhập là một dòng; hai thiết bị có hai dòng và logout chỉ xóa dòng của phiên hiện tại.
export const sessions = pgTable(
  'sessions',
  {
    // Định danh nội bộ, KHÔNG dùng thay token đăng nhập.
    id: uuid('id').primaryKey(),
    // CASCADE chỉ để dọn phiên nếu user bị xóa bằng quy trình tương lai; MVP chưa có xóa tài khoản.
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    // SHA-256 (hex) của token trong cookie. Token gốc không bao giờ nằm trong database.
    tokenHash: text('token_hash').notNull().unique(),
    // Synchronizer CSRF token: giá trị ngẫu nhiên độc lập, lưu nguyên để trả lại khi reload.
    // Khác token đăng nhập: tự nó không đủ để đăng nhập.
    csrfToken: text('csrf_token').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    // Hạn tuyệt đối do ứng dụng đặt (7 ngày). Hết hạn được kiểm trong truy vấn xác thực mỗi request,
    // không dùng CHECK với now() vì thời gian trôi không tự chạy lại CHECK.
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  },
  table => [
    check('sessions_token_hash_format', sql`${table.tokenHash} ~ '^[0-9a-f]{64}$'`),
    check('sessions_csrf_token_format', sql`${table.csrfToken} ~ '^[0-9a-f]{64}$'`),
    check('sessions_expires_after_created', sql`${table.expiresAt} > ${table.createdAt}`),
    // Tìm/hủy mọi phiên của một tài khoản.
    index('sessions_user_id_idx').on(table.userId),
    // Dọn phiên hết hạn.
    index('sessions_expires_at_idx').on(table.expiresAt),
  ],
)

export type Session = typeof sessions.$inferSelect
export type NewSession = typeof sessions.$inferInsert
