import { sql } from 'drizzle-orm'
import { check, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'

// Theo docs/DU-LIEU.md mục 6.2. Không có role toàn ứng dụng và chưa có email_verified ở MVP.
export const users = pgTable(
  'users',
  {
    // Backend tạo UUID ngẫu nhiên khi INSERT; không đặt DEFAULT ở database.
    id: uuid('id').primaryKey(),
    // UNIQUE là chốt chặn cuối cho hai request đăng ký cùng email, không dựa vào SELECT kiểm trước.
    email: text('email').notNull().unique(),
    passwordHash: text('password_hash').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  table => [
    check('users_email_length', sql`char_length(${table.email}) between 1 and 254`),
    // Email đã chuẩn hóa trước khi lưu: chữ thường, không khoảng trắng đầu/cuối.
    check('users_email_normalized', sql`${table.email} = lower(btrim(${table.email}))`),
    check('users_password_hash_not_empty', sql`char_length(${table.passwordHash}) > 0`),
  ],
)

export type User = typeof users.$inferSelect
export type NewUser = typeof users.$inferInsert
