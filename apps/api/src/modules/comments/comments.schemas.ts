import { commentBodySchema } from '@teamboard/contracts'
import { z } from 'zod'
import { intString } from '../workspaces/workspaces.schemas.js'

export const commentBodyRequestSchema = z.strictObject({ body: commentBodySchema })

export const taskScopeParamsSchema = z.strictObject({
  workspaceId: z.uuid('Mã nhóm không hợp lệ.'),
  taskId: z.uuid('Mã công việc không hợp lệ.'),
})
export const commentParamsSchema = z.strictObject({
  workspaceId: z.uuid('Mã nhóm không hợp lệ.'),
  taskId: z.uuid('Mã công việc không hợp lệ.'),
  commentId: z.uuid('Mã bình luận không hợp lệ.'),
})

export const listCommentsQuerySchema = z.strictObject({
  page: intString('page', 1, 100_000).default(1),
  limit: intString('limit', 1, 100).default(20),
})
export type ListCommentsQuery = z.output<typeof listCommentsQuerySchema>
