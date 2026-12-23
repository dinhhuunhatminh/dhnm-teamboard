import {
  codePoints,
  dueDateSchema,
  taskDescriptionSchema,
  taskStatusSchema,
  taskTitleSchema,
  versionSchema,
} from '@teamboard/contracts'
import { z } from 'zod'
import { intString } from '../workspaces/workspaces.schemas.js'

// Quy tắc theo docs/API.md mục 5–6 và 11. strictObject: field lạ (workspaceId, projectId, createdBy, archivedAt...) bị từ chối.
const assigneeField = z.uuid('Mã người được giao không hợp lệ.').nullable()

export const createTaskBodySchema = z.strictObject({
  title: taskTitleSchema,
  description: taskDescriptionSchema.default(''),
  status: taskStatusSchema.default('todo'),
  assigneeUserId: assigneeField.default(null),
  dueDate: dueDateSchema.nullable().default(null),
})

// PATCH: bỏ field = giữ nguyên; null chỉ hợp lệ với assigneeUserId và dueDate. Bắt buộc có version và ít nhất một field sửa.
export const updateTaskBodySchema = z
  .strictObject({
    version: versionSchema,
    title: taskTitleSchema.optional(),
    description: taskDescriptionSchema.optional(),
    status: taskStatusSchema.optional(),
    assigneeUserId: assigneeField.optional(),
    dueDate: dueDateSchema.nullable().optional(),
  })
  .refine(
    body =>
      body.title !== undefined ||
      body.description !== undefined ||
      body.status !== undefined ||
      body.assigneeUserId !== undefined ||
      body.dueDate !== undefined,
    { message: 'Cần sửa ít nhất một trường.', path: ['title'] },
  )

// Kéo thả: chuyển thẻ sang cột `status`, đặt ngay SAU thẻ afterTaskId (null = đầu cột).
export const moveTaskBodySchema = z.strictObject({
  version: versionSchema,
  status: taskStatusSchema,
  afterTaskId: z.uuid('Mã thẻ đứng trước không hợp lệ.').nullable(),
})

export const versionBodySchema = z.strictObject({ version: versionSchema })

export const workspaceParamsSchema = z.strictObject({ workspaceId: z.uuid('Mã nhóm không hợp lệ.') })
export const projectScopeParamsSchema = z.strictObject({
  workspaceId: z.uuid('Mã nhóm không hợp lệ.'),
  projectId: z.uuid('Mã dự án không hợp lệ.'),
})
export const taskParamsSchema = z.strictObject({
  workspaceId: z.uuid('Mã nhóm không hợp lệ.'),
  taskId: z.uuid('Mã công việc không hợp lệ.'),
})

export const TASK_SORTS = ['createdAt', 'updatedAt', 'title', 'dueDate', 'position'] as const

// assignee: UUID, 'me' (người gọi) hoặc 'unassigned'. Không truyền = không lọc; KHÔNG có giá trị 'all'.
export const listTasksQuerySchema = z.strictObject({
  page: intString('page', 1, 100_000).default(1),
  limit: intString('limit', 1, 100).default(20),
  archive: z.enum(['active', 'archived', 'all'], 'archive phải là active, archived hoặc all.').default('active'),
  q: z
    .string('q phải là chuỗi.')
    .trim()
    .refine(value => codePoints(value) <= 100, 'q tối đa 100 ký tự.')
    .optional(),
  status: taskStatusSchema.optional(),
  assignee: z.union([z.uuid('assignee phải là UUID, me hoặc unassigned.'), z.enum(['me', 'unassigned'])]).optional(),
  sort: z.enum(TASK_SORTS, 'sort phải là createdAt, updatedAt, title, dueDate hoặc position.').default('createdAt'),
  order: z.enum(['asc', 'desc'], 'order phải là asc hoặc desc.').default('desc'),
})

export type ListTasksQuery = z.output<typeof listTasksQuerySchema>
