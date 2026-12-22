import type { PageMeta } from '@teamboard/contracts'
import { Router, type Router as ExpressRouter } from 'express'
import type { Db } from '../../db/client.js'
import { parseWith } from '../../lib/validate.js'
import { getAuth, loadSession, requireAuth, requireCsrf } from '../../middleware/session.js'
import { toMember } from '../workspaces/members.dto.js'
import { toWorkspacePublic } from '../workspaces/workspaces.dto.js'
import { emptyBodySchema, parseParams, parseQuery, workspaceParamsSchema } from '../workspaces/workspaces.schemas.js'
import { toInvitation } from './invitations.dto.js'
import {
  acceptInvitationBodySchema,
  createInvitationBodySchema,
  invitationParamsSchema,
  listInvitationsQuerySchema,
} from './invitations.schemas.js'
import { acceptInvitation, createInvitation, listWorkspaceInvitations, revokeInvitation } from './invitations.service.js'

// Route quản lý lời mời của một nhóm, gắn vào router workspace (đã có loadSession, requireAuth, requireCsrf).
export function registerInvitationRoutes(router: ExpressRouter, db: Db, frontendOrigin: string): void {
  router.get('/:workspaceId/invitations', async (req, res) => {
    const query = parseQuery(listInvitationsQuerySchema, req.query)
    const { workspaceId } = parseParams(workspaceParamsSchema, req.params)
    const { user } = getAuth(res)
    const { items, total } = await listWorkspaceInvitations(db, { userId: user.id, workspaceId }, query)

    const now = new Date()
    const meta: PageMeta = { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) }
    res.json({ data: items.map(row => toInvitation(row, now)), meta })
  })

  router.post('/:workspaceId/invitations', async (req, res) => {
    const { workspaceId } = parseParams(workspaceParamsSchema, req.params)
    const body = parseWith(createInvitationBodySchema, req.body)
    const { user } = getAuth(res)
    const { row, acceptUrl } = await createInvitation(db, {
      userId: user.id,
      workspaceId,
      email: body.email,
      role: body.role,
      frontendOrigin,
    })
    res.status(201).json({ data: { invitation: toInvitation(row, new Date()), acceptUrl } })
  })

  router.post('/:workspaceId/invitations/:invitationId/revoke', async (req, res) => {
    const params = parseParams(invitationParamsSchema, req.params)
    parseWith(emptyBodySchema, req.body)
    const { user } = getAuth(res)
    const row = await revokeInvitation(db, { userId: user.id, ...params })
    res.json({ data: toInvitation(row, new Date()) })
  })
}

// POST /api/invitations/accept: người nhận đã đăng nhập, gửi token lấy từ link mời.
export function invitationsRouter(options: { db: Db; cookieName: string }): ExpressRouter {
  const { db } = options
  const router = Router()
  router.use(loadSession({ db, cookieName: options.cookieName }), requireAuth, requireCsrf)

  router.post('/accept', async (req, res) => {
    const body = parseWith(acceptInvitationBodySchema, req.body)
    const { user } = getAuth(res)
    const result = await acceptInvitation(db, { userId: user.id, userEmail: user.email, token: body.token })
    res.json({
      data: {
        workspace: toWorkspacePublic(result.workspace, result.role),
        membership: toMember(result.member),
      },
    })
  })

  return router
}
