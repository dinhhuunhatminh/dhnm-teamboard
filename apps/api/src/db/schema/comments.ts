import { sql } from 'drizzle-orm'
import { check, index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import { tasks } from './tasks.js'
import { users } from './users.js'

// Bình luận của một task (docs/MO-RONG.md mục 1). Xóa là xóa mềm (deleted_at) để còn dấu vết; danh sách bỏ qua
// bình luận đã xóa. Nhóm của bình luận suy ra từ task: truy vấn luôn nối tasks và lọc theo workspace_id.
export const taskComments = pgTable(
  'task_comments',
  {
    id: uuid('id').primaryKey(),
    taskId: uuid('task_id')
      .notNull()
      .references(() => tasks.id, { onDelete: 'cascade' }),
    // Trỏ tài khoản chứ không trỏ membership: tác giả rời nhóm vẫn giữ bình luận.
    authorId: uuid('author_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    body: text('body').notNull(),
    editedAt: timestamp('edited_at', { withTimezone: true }),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  table => [
    check('task_comments_body_length', sql`char_length(${table.body}) between 1 and 2000`),
    check('task_comments_body_trimmed', sql`${table.body} = btrim(${table.body})`),
    // Danh sách bình luận còn hiệu lực của một task, cũ trước.
    index('task_comments_task_active_idx')
      .on(table.taskId, table.createdAt, table.id)
      .where(sql`${table.deletedAt} is null`),
  ],
)

export type TaskComment = typeof taskComments.$inferSelect
