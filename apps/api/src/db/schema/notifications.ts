import { sql } from 'drizzle-orm'
import { check, index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import { tasks } from './tasks.js'
import { users } from './users.js'
import { workspaces } from './workspaces.js'

// Thông báo trong ứng dụng (docs/MO-RONG.md mục 3). Mỗi dòng gửi tới MỘT người nhận về MỘT công việc.
export const NOTIFICATION_TYPES = ['task_assigned', 'comment_added'] as const
export type NotificationType = (typeof NOTIFICATION_TYPES)[number]

export const notifications = pgTable(
  'notifications',
  {
    id: uuid('id').primaryKey(),
    recipientId: uuid('recipient_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    // Người gây ra sự kiện; không bao giờ trùng người nhận (không tự báo cho chính mình).
    actorId: uuid('actor_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'restrict' }),
    taskId: uuid('task_id')
      .notNull()
      .references(() => tasks.id, { onDelete: 'cascade' }),
    type: text('type').$type<NotificationType>().notNull(),
    readAt: timestamp('read_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  table => [
    check('notifications_type_valid', sql`${table.type} in ('task_assigned', 'comment_added')`),
    check('notifications_not_self', sql`${table.recipientId} <> ${table.actorId}`),
    // Danh sách của một người, mới nhất trước.
    index('notifications_recipient_idx').on(table.recipientId, table.createdAt.desc(), table.id.desc()),
    // Đếm chưa đọc nhanh.
    index('notifications_recipient_unread_idx').on(table.recipientId).where(sql`${table.readAt} is null`),
  ],
)

export type Notification = typeof notifications.$inferSelect
