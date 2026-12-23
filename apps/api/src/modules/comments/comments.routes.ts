import type { Router } from 'express'
import type { Db } from '../../db/client.js'
import { parseWith } from '../../lib/validate.js'
import { getAuth } from '../../middleware/session.js'
import { emptyBodySchema, emptyQuerySchema, parseParams, parseQuery } from '../workspaces/workspaces.schemas.js'
import { toComment } from './comments.dto.js'
import {
  commentBodyRequestSchema,
  commentParamsSchema,
  listCommentsQuerySchema,
  taskScopeParamsSchema,
} from './comments.schemas.js'
import { createComment, deleteComment, listTaskComments, updateComment } from './comments.service.js'

// Gắn route bình luận vào router workspace (đã có loadSession, requireAuth, requireCsrf phía trên).
export function registerCommentRoutes(router: Router, db: Db): void {
  router.get('/:workspaceId/tasks/:taskId/comments', async (req, res) => {
    const query = parseQuery(listCommentsQuerySchema, req.query)
    const { workspaceId, taskId } = parseParams(taskScopeParamsSchema, req.params)
    const { user } = getAuth(res)
    const { items, total } = await listTaskComments(db, { userId: user.id, workspaceId, taskId, ...query })
    res.json({
      data: items.map(toComment),
      meta: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) },
    })
  })

  router.post('/:workspaceId/tasks/:taskId/comments', async (req, res) => {
    parseQuery(emptyQuerySchema, req.query)
    const { workspaceId, taskId } = parseParams(taskScopeParamsSchema, req.params)
    const { body } = parseWith(commentBodyRequestSchema, req.body)
    const { user } = getAuth(res)
    res.status(201).json({ data: toComment(await createComment(db, { userId: user.id, workspaceId, taskId, body })) })
  })

  router.patch('/:workspaceId/tasks/:taskId/comments/:commentId', async (req, res) => {
    const { workspaceId, taskId, commentId } = parseParams(commentParamsSchema, req.params)
    const { body } = parseWith(commentBodyRequestSchema, req.body)
    const { user } = getAuth(res)
    res.json({ data: toComment(await updateComment(db, { userId: user.id, workspaceId, taskId, commentId, body })) })
  })

  router.delete('/:workspaceId/tasks/:taskId/comments/:commentId', async (req, res) => {
    const { workspaceId, taskId, commentId } = parseParams(commentParamsSchema, req.params)
    parseWith(emptyBodySchema, req.body)
    const { user } = getAuth(res)
    await deleteComment(db, { userId: user.id, workspaceId, taskId, commentId })
    res.status(204).end()
  })
}
