import { sql } from 'drizzle-orm'
import { check, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'

// Theo docs/DU-LIEU.md mục 6.4. Workspace là ranh giới quyền: mọi project/task thuộc về đúng một workspace.
export const workspaces = pgTable(
  'workspaces',
  {
    // Backend tạo UUID ngẫu nhiên khi INSERT; không đặt DEFAULT ở database (giống users).
    id: uuid('id').primaryKey(),
    // Không UNIQUE: hai nhóm được trùng tên. Tên đã chuẩn hóa (btrim) trước khi lưu.
    name: text('name').notNull(),
    // NULL = chưa lưu trữ; có giá trị = đã lưu trữ vào thời điểm đó (lưu trữ thay cho xóa cứng).
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    // DEFAULT chỉ có tác dụng khi INSERT; câu UPDATE của ứng dụng phải tự đặt lại cột này.
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  table => [
    check('workspaces_name_length', sql`char_length(${table.name}) between 1 and 100`),
    check('workspaces_name_trimmed', sql`${table.name} = btrim(${table.name})`),
  ],
)

export type Workspace = typeof workspaces.$inferSelect
export type NewWorkspace = typeof workspaces.$inferInsert
