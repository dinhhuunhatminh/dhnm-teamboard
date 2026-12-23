import type { PageMeta } from '@teamboard/contracts'
import { Router } from 'express'
import type { Db } from '../../db/client.js'
import { parseWith } from '../../lib/validate.js'
import { getAuth, loadSession, requireAuth, requireCsrf } from '../../middleware/session.js'
import { registerInvitationRoutes } from '../invitations/invitations.routes.js'
import { registerMemberRoutes } from './members.routes.js'
import { registerProjectRoutes } from '../projects/projects.routes.js'
import { registerSummaryRoutes } from '../summary/summary.routes.js'
import { registerActivityRoutes } from '../activity/activity.routes.js'
import { registerAttachmentRoutes } from '../attachments/attachments.routes.js'
import { registerCommentRoutes } from '../comments/comments.routes.js'
import { registerTaskRoutes } from '../tasks/tasks.routes.js'
import { toWorkspacePublic } from './workspaces.dto.js'
import {
  createWorkspaceBodySchema,
  emptyBodySchema,
  emptyQuerySchema,
  listWorkspacesQuerySchema,
  parseParams,
  parseQuery,
  updateWorkspaceBodySchema,
  workspaceParamsSchema,
} from './workspaces.schemas.js'
import {
  archiveWorkspace,
  createWorkspace,
  getMyWorkspace,
  listMyWorkspaces,
  renameWorkspace,
  restoreWorkspace,
} from './workspaces.service.js'

// Mọi route dưới đây cần đăng nhập; route ghi (POST/PATCH) thêm kiểm CSRF (requireCsrf bỏ qua GET).
// Origin, kiểu JSON và giới hạn tần suất đã được kiểm ở securityMiddleware cho toàn bộ /api.
export function workspacesRouter(options: { db: Db; cookieName: string; frontendOrigin: string; uploadDir: string }): Router {
  const { db } = options
  const router = Router()

  router.use(loadSession({ db, cookieName: options.cookieName }), requireAuth, requireCsrf)

  router.get('/', async (req, res) => {
    const query = parseQuery(listWorkspacesQuerySchema, req.query)
    const { user } = getAuth(res)
    const { items, total } = await listMyWorkspaces(db, user.id, query)

    const meta: PageMeta = {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    }
    res.json({ data: items.map(item => toWorkspacePublic(item.workspace, item.role)), meta })
  })

  router.post('/', async (req, res) => {
    const body = parseWith(createWorkspaceBodySchema, req.body)
    const { user } = getAuth(res)
    const created = await createWorkspace(db, user.id, body.name)
    res.status(201).json({ data: toWorkspacePublic(created.workspace, created.role) })
  })

  router.get('/:workspaceId', async (req, res) => {
    parseQuery(emptyQuerySchema, req.query)
    const { workspaceId } = parseParams(workspaceParamsSchema, req.params)
    const { user } = getAuth(res)
    const found = await getMyWorkspace(db, user.id, workspaceId)
    res.json({ data: toWorkspacePublic(found.workspace, found.role) })
  })

  router.patch('/:workspaceId', async (req, res) => {
    const { workspaceId } = parseParams(workspaceParamsSchema, req.params)
    const body = parseWith(updateWorkspaceBodySchema, req.body)
    const { user } = getAuth(res)
    const updated = await renameWorkspace(db, user.id, workspaceId, body.name)
    res.json({ data: toWorkspacePublic(updated.workspace, updated.role) })
  })

  router.post('/:workspaceId/archive', async (req, res) => {
    const { workspaceId } = parseParams(workspaceParamsSchema, req.params)
    parseWith(emptyBodySchema, req.body)
    const { user } = getAuth(res)
    const updated = await archiveWorkspace(db, user.id, workspaceId)
    res.json({ data: toWorkspacePublic(updated.workspace, updated.role) })
  })

  router.post('/:workspaceId/restore', async (req, res) => {
    const { workspaceId } = parseParams(workspaceParamsSchema, req.params)
    parseWith(emptyBodySchema, req.body)
    const { user } = getAuth(res)
    const updated = await restoreWorkspace(db, user.id, workspaceId)
    res.json({ data: toWorkspacePublic(updated.workspace, updated.role) })
  })

  registerMemberRoutes(router, db)
  registerInvitationRoutes(router, db, options.frontendOrigin)
  registerProjectRoutes(router, db)
  registerTaskRoutes(router, db)
  registerCommentRoutes(router, db)
  registerActivityRoutes(router, db)
  registerSummaryRoutes(router, db)
  registerAttachmentRoutes(router, db, options.uploadDir)

  return router
}
