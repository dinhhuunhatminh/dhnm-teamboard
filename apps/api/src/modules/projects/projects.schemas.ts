import { projectDescriptionSchema, projectNameSchema, versionSchema } from '@teamboard/contracts'
import { z } from 'zod'
import { listWorkspacesQuerySchema } from '../workspaces/workspaces.schemas.js'

// Quy tắc theo docs/API.md mục 5–6 và 10. strictObject: field lạ (workspaceId, createdBy, archivedAt...) bị từ chối.
export const createProjectBodySchema = z.strictObject({
  name: projectNameSchema,
  description: projectDescriptionSchema.default(''),
})

// PATCH bỏ field nghĩa là giữ nguyên; bắt buộc có version và ít nhất một field được sửa ({version} đơn lẻ là 400).
export const updateProjectBodySchema = z
  .strictObject({
    version: versionSchema,
    name: projectNameSchema.optional(),
    description: projectDescriptionSchema.optional(),
  })
  .refine(body => body.name !== undefined || body.description !== undefined, {
    message: 'Cần sửa ít nhất một trường.',
    path: ['name'],
  })

export const versionBodySchema = z.strictObject({ version: versionSchema })

export const projectsParamsSchema = z.strictObject({ workspaceId: z.uuid('Mã nhóm không hợp lệ.') })
export const projectParamsSchema = z.strictObject({
  workspaceId: z.uuid('Mã nhóm không hợp lệ.'),
  projectId: z.uuid('Mã dự án không hợp lệ.'),
})

// Cùng bộ tham số với danh sách nhóm: page, limit, archive, q.
export const listProjectsQuerySchema = listWorkspacesQuerySchema
export type ListProjectsQuery = z.output<typeof listProjectsQuerySchema>
