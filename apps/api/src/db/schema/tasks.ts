import { sql } from 'drizzle-orm'
import { check, date, doublePrecision, foreignKey, index, integer, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import { memberships } from './memberships.js'
import { projects } from './projects.js'
import { users } from './users.js'

// Theo docs/DU-LIEU.md mục 7.2–7.4. Task thuộc đúng một project; workspace_id lưu thẳng (dư thừa có kiểm soát) để
// lọc theo nhóm được ngay và để hai khóa ngoại GHÉP bên dưới bảo vệ dữ liệu ở tầng database.
export const TASK_STATUSES = ['todo', 'in_progress', 'done'] as const
export type TaskStatus = (typeof TASK_STATUSES)[number]

export const tasks = pgTable(
  'tasks',
  {
    id: uuid('id').primaryKey(),
    // Không có FK riêng tới workspaces: FK ghép tới projects (project_id, workspace_id) đã bảo đảm nhóm này có thật
    // và project thuộc đúng nhóm. Workspace thật phải lấy từ project đã xác minh, không chép từ body client.
    workspaceId: uuid('workspace_id').notNull(),
    projectId: uuid('project_id').notNull(),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    status: text('status').$type<TaskStatus>().notNull().default('todo'),
    // Trỏ tài khoản chứ không trỏ membership: người tạo rời nhóm vẫn giữ task.
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    // NULL = chưa giao. Khi có giá trị phải là thành viên của CÙNG nhóm (FK ghép bên dưới); riêng role không phải
    // viewer thì FK không kiểm được, do nghiệp vụ kiểm.
    assigneeUserId: uuid('assignee_user_id'),
    // Ngày lịch thuần (không múi giờ): API giữ chuỗi YYYY-MM-DD, không đổi qua Date nên không lệch ngày.
    dueDate: date('due_date', { mode: 'string' }),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    // Thứ tự trong cột Kanban (cùng project + status), nhỏ trước. Số thực với khoảng cách 1024: chèn giữa hai thẻ
    // bằng trung bình cộng, chỉ cần đánh số lại cả cột khi hai thẻ sát nhau quá (docs/MO-RONG.md mục 2).
    position: doublePrecision('position').notNull().default(0),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  table => [
    check('tasks_title_length', sql`char_length(${table.title}) between 1 and 120`),
    check('tasks_title_trimmed', sql`${table.title} = btrim(${table.title})`),
    check('tasks_description_length', sql`char_length(${table.description}) <= 5000`),
    check('tasks_status_valid', sql`${table.status} in ('todo', 'in_progress', 'done')`),
    check('tasks_version_positive', sql`${table.version} > 0`),
    // FK 1: task khai workspace A nhưng project thuộc B bị database từ chối.
    foreignKey({
      name: 'tasks_project_workspace_fk',
      columns: [table.projectId, table.workspaceId],
      foreignColumns: [projects.id, projects.workspaceId],
    }).onDelete('restrict'),
    // FK 2: assignee phải là thành viên của cùng nhóm. MATCH SIMPLE (mặc định): assignee NULL thì bỏ qua kiểm tra.
    // RESTRICT cố ý chặn xóa membership khi task còn được giao: code buộc phải bỏ assignee trước.
    foreignKey({
      name: 'tasks_assignee_membership_fk',
      columns: [table.workspaceId, table.assigneeUserId],
      foreignColumns: [memberships.workspaceId, memberships.userId],
    }).onDelete('restrict'),
    // Tìm task theo project (gồm cả lưu trữ) và phục vụ FK 1.
    index('tasks_project_workspace_idx').on(table.projectId, table.workspaceId),
    // Bỏ assignee khi rời nhóm / hạ quyền (gồm cả task lưu trữ) và phục vụ FK 2.
    index('tasks_workspace_assignee_idx')
      .on(table.workspaceId, table.assigneeUserId)
      .where(sql`${table.assigneeUserId} is not null`),
    // Cột Kanban: thẻ đang hoạt động của một project theo trạng thái và thứ tự.
    // Tìm theo tiêu đề (ILIKE '%...%'); cần extension pg_trgm, tạo trong migration.
    index('tasks_title_trgm_idx').using('gin', table.title.op('gin_trgm_ops')),
    index('tasks_board_idx')
      .on(table.workspaceId, table.projectId, table.status, table.position, table.id)
      .where(sql`${table.archivedAt} is null`),
    // Danh sách task đang hoạt động của một project, mới nhất trước.
    index('tasks_project_active_idx')
      .on(table.workspaceId, table.projectId, table.createdAt.desc(), table.id.desc())
      .where(sql`${table.archivedAt} is null`),
    // "Việc của tôi" trong một nhóm.
    index('tasks_assignee_active_idx')
      .on(table.workspaceId, table.assigneeUserId, table.createdAt.desc(), table.id.desc())
      .where(sql`${table.archivedAt} is null and ${table.assigneeUserId} is not null`),
  ],
)

export type Task = typeof tasks.$inferSelect
export type NewTask = typeof tasks.$inferInsert
