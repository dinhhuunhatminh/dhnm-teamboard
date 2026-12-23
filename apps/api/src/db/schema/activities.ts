import { sql } from 'drizzle-orm'
import { bigint, check, index, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import { tasks } from './tasks.js'
import { users } from './users.js'
import { workspaces } from './workspaces.js'

// Nhật ký hoạt động (docs/MO-RONG.md mục 6): mỗi dòng là một sự kiện đã xảy ra với một công việc. Ghi trong cùng
// transaction với thao tác nên không có sự kiện ma và không bỏ sót. Không có UPDATE/DELETE qua API.
export const ACTIVITY_TYPE_VALUES = [
  'task_created',
  'status_changed',
  'assignee_changed',
  'title_changed',
  'description_changed',
  'due_date_changed',
  'task_archived',
  'task_restored',
  'comment_added',
  'attachment_added',
  'attachment_removed',
] as const

export const taskActivities = pgTable(
  'task_activities',
  {
    id: uuid('id').primaryKey(),
    // Thứ tự xảy ra: now() trong cùng một transaction giống hệt nhau nên không đủ để xếp các sự kiện của một lần sửa.
    seq: bigint('seq', { mode: 'number' }).generatedAlwaysAsIdentity().notNull(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    taskId: uuid('task_id')
      .notNull()
      .references(() => tasks.id, { onDelete: 'cascade' }),
    actorId: uuid('actor_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    type: text('type').notNull(),
    details: jsonb('details').$type<Record<string, string | null>>().notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  table => [
    check(
      'task_activities_type_valid',
      sql`${table.type} in (${sql.raw(ACTIVITY_TYPE_VALUES.map(value => `'${value}'`).join(', '))})`,
    ),
    index('task_activities_task_idx').on(table.taskId, table.seq.desc()),
    index('task_activities_workspace_idx').on(table.workspaceId, table.seq.desc()),
  ],
)
