import type { PageMeta } from '@teamboard/contracts'
import type { Router } from 'express'
import type { Db } from '../../db/client.js'
import { parseWith } from '../../lib/validate.js'
import { getAuth } from '../../middleware/session.js'
import { toMember } from './members.dto.js'
import {
  changeRoleBodySchema,
  listMembersQuerySchema,
  memberParamsSchema,
  transferOwnerBodySchema,
} from './members.schemas.js'
import { changeMemberRole, leaveWorkspace, listWorkspaceMembers, removeMember, transferOwner } from './members.service.js'
import { toWorkspacePublic } from './workspaces.dto.js'
import {
  emptyBodySchema,
  emptyQuerySchema,
  parseParams,
  parseQuery,
  workspaceParamsSchema,
} from './workspaces.schemas.js'

// Gắn các route thành viên vào router workspace (đã có loadSession, requireAuth, requireCsrf ở phía trên).
export function registerMemberRoutes(router: Router, db: Db): void {
  router.get('/:workspaceId/members', async (req, res) => {
    const query = parseQuery(listMembersQuerySchema, req.query)
    const { workspaceId } = parseParams(workspaceParamsSchema, req.params)
    const { user } = getAuth(res)
    const { items, total } = await listWorkspaceMembers(db, user.id, workspaceId, query)

    const meta: PageMeta = { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) }
    res.json({ data: items.map(toMember), meta })
  })

  router.patch('/:workspaceId/members/:userId/role', async (req, res) => {
    const params = parseParams(memberParamsSchema, req.params)
    const body = parseWith(changeRoleBodySchema, req.body)
    const { user } = getAuth(res)
    const member = await changeMemberRole(db, {
      userId: user.id,
      workspaceId: params.workspaceId,
      targetUserId: params.userId,
      role: body.role,
    })
    res.json({ data: toMember(member) })
  })

  router.delete('/:workspaceId/members/:userId', async (req, res) => {
    const params = parseParams(memberParamsSchema, req.params)
    parseWith(emptyBodySchema, req.body)
    const { user } = getAuth(res)
    await removeMember(db, { userId: user.id, workspaceId: params.workspaceId, targetUserId: params.userId })
    res.status(204).end()
  })

  router.post('/:workspaceId/leave', async (req, res) => {
    const { workspaceId } = parseParams(workspaceParamsSchema, req.params)
    parseWith(emptyBodySchema, req.body)
    const { user } = getAuth(res)
    await leaveWorkspace(db, { userId: user.id, workspaceId })
    res.status(204).end()
  })

  router.post('/:workspaceId/transfer-owner', async (req, res) => {
    parseQuery(emptyQuerySchema, req.query)
    const { workspaceId } = parseParams(workspaceParamsSchema, req.params)
    const body = parseWith(transferOwnerBodySchema, req.body)
    const { user } = getAuth(res)
    const result = await transferOwner(db, { userId: user.id, workspaceId, targetUserId: body.userId })
    res.json({
      data: {
        workspace: toWorkspacePublic(result.workspace, result.actorRole),
        owner: toMember(result.owner),
      },
    })
  })
}
