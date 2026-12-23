import { z } from 'zod'

export const attachmentScopeParamsSchema = z.strictObject({
  workspaceId: z.uuid('Mã nhóm không hợp lệ.'),
  taskId: z.uuid('Mã công việc không hợp lệ.'),
})
export const attachmentParamsSchema = z.strictObject({
  workspaceId: z.uuid('Mã nhóm không hợp lệ.'),
  taskId: z.uuid('Mã công việc không hợp lệ.'),
  attachmentId: z.uuid('Mã tệp không hợp lệ.'),
})
