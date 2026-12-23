import { sql } from 'drizzle-orm'
import { check, index, integer, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import { tasks } from './tasks.js'
import { users } from './users.js'

// Metadata tệp đính kèm (docs/MO-RONG.md mục 5). Nội dung nằm trên đĩa, tên tệp trên đĩa chính là id (không dùng tên
// người dùng đặt nên không có path traversal). Xóa là xóa mềm: dòng còn lại để lưu dấu vết, nội dung bị xóa khỏi đĩa.
export const taskAttachments = pgTable(
  'task_attachments',
  {
    id: uuid('id').primaryKey(),
    taskId: uuid('task_id')
      .notNull()
      .references(() => tasks.id, { onDelete: 'cascade' }),
    uploaderId: uuid('uploader_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    fileName: text('file_name').notNull(),
    contentType: text('content_type').notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  table => [
    check('task_attachments_name_length', sql`char_length(${table.fileName}) between 1 and 200`),
    check('task_attachments_size', sql`${table.sizeBytes} between 1 and 5242880`),
    index('task_attachments_task_active_idx')
      .on(table.taskId, table.createdAt, table.id)
      .where(sql`${table.deletedAt} is null`),
  ],
)
