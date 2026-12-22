import { INVITATION_STATUSES, invitationTokenSchema } from '@teamboard/contracts'
import { z } from 'zod'
import { intString } from '../workspaces/workspaces.schemas.js'

export { createInvitationBodySchema } from '@teamboard/contracts'

export const listInvitationsQuerySchema = z.strictObject({
  page: intString('page', 1, 100_000).default(1),
  limit: intString('limit', 1, 100).default(20),
  status: z
    .enum([...INVITATION_STATUSES, 'all'], 'status phải là pending, accepted, revoked, expired hoặc all.')
    .default('pending'),
})

export const invitationParamsSchema = z.strictObject({
  workspaceId: z.uuid('Mã nhóm không hợp lệ.'),
  invitationId: z.uuid('Mã lời mời không hợp lệ.'),
})

export const acceptInvitationBodySchema = z.strictObject({ token: invitationTokenSchema })
