import type { Router } from 'express'
import { z } from 'zod'
import type { Db } from '../../db/client.js'
import { getAuth } from '../../middleware/session.js'
import { intString, parseParams, parseQuery, workspaceParamsSchema } from '../workspaces/workspaces.schemas.js'
import { taskScopeParamsSchema } from '../comments/comments.schemas.js'
import { toActivity } from './activity.dto.js'
import { listActivityOfTask, listActivityOfWorkspace } from './activity.service.js'

const querySchema = z.strictObject({
  page: intString('page', 1, 100_000).default(1),
  limit: intString('limit', 1, 50).default(20),
})

// Chỉ đọc: nhật ký không có route ghi/sửa/xóa nào.
export function registerActivityRoutes(router: Router, db: Db): void {
  router.get('/:workspaceId/tasks/:taskId/activity', async (req, res) => {
    const query = parseQuery(querySchema, req.query)
    const { workspaceId, taskId } = parseParams(taskScopeParamsSchema, req.params)
    const { user } = getAuth(res)
    const { items, total } = await listActivityOfTask(db, { userId: user.id, workspaceId, taskId, ...query })
    res.json({
      data: items.map(toActivity),
      meta: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) },
    })
  })

  router.get('/:workspaceId/activity', async (req, res) => {
    const query = parseQuery(querySchema, req.query)
    const { workspaceId } = parseParams(workspaceParamsSchema, req.params)
    const { user } = getAuth(res)
    const { items, total } = await listActivityOfWorkspace(db, { userId: user.id, workspaceId, ...query })
    res.json({
      data: items.map(toActivity),
      meta: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) },
    })
  })
}
