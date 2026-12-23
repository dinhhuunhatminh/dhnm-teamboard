import { z } from 'zod'
import { intString } from '../workspaces/workspaces.schemas.js'

export const listNotificationsQuerySchema = z.strictObject({
  page: intString('page', 1, 100_000).default(1),
  limit: intString('limit', 1, 100).default(20),
  status: z.enum(['all', 'unread'], 'status phải là all hoặc unread.').default('all'),
})
export const notificationParamsSchema = z.strictObject({ notificationId: z.uuid('Mã thông báo không hợp lệ.') })
