import { sql } from 'drizzle-orm'
import { check, index, integer, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core'
import { users } from './users.js'
import { workspaces } from './workspaces.js'

// Theo docs/DU-LIEU.md mục 7.1. Project luôn thuộc đúng một workspace; workspace_id lưu thẳng ở đây (không suy
// ra qua bảng khác) để mọi truy vấn lọc theo nhóm được ngay và để bảng tasks sau này ghép khóa ngoại với cặp (id, workspace_id).
export const projects = pgTable(
  'projects',
  {
    id: uuid('id').primaryKey(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'restrict' }),
    // Được trùng tên. Đã trim ở API; CHECK ở database là lớp kiểm thêm.
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    // Trỏ tài khoản chứ không trỏ membership: tác giả rời nhóm vẫn giữ project (docs/DU-LIEU.md mục 7.1).
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    // NULL = chưa lưu trữ riêng. Cờ này chỉ nói về CHÍNH project; project còn bị coi là lưu trữ nếu nhóm cha lưu trữ.
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    // Khóa lạc quan: mỗi lần sửa/lưu trữ/khôi phục phải gửi đúng version đang thấy, thành công thì +1.
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  table => [
    check('projects_name_length', sql`char_length(${table.name}) between 1 and 100`),
    check('projects_name_trimmed', sql`${table.name} = btrim(${table.name})`),
    check('projects_description_length', sql`char_length(${table.description}) <= 2000`),
    check('projects_version_positive', sql`${table.version} > 0`),
    // Đích của khóa ngoại ghép từ tasks (project_id, workspace_id): database tự đảm bảo task cùng nhóm với project.
    unique('projects_id_workspace_unique').on(table.id, table.workspaceId),
    // Danh sách project đang hoạt động của một nhóm: mới nhất trước, id phá hòa.
    index('projects_workspace_active_idx')
      .on(table.workspaceId, table.createdAt.desc(), table.id.desc())
      .where(sql`${table.archivedAt} is null`),
  ],
)

export type Project = typeof projects.$inferSelect
export type NewProject = typeof projects.$inferInsert
