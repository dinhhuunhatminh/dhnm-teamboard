import type { Router } from 'express'
import { dueDateSchema } from '@teamboard/contracts'
import { z } from 'zod'
import type { Db } from '../../db/client.js'
import { ApiError } from '../../lib/api-error.js'
import { getAuth } from '../../middleware/session.js'
import { findWorkspaceForUser } from '../workspaces/workspaces.repository.js'
import { parseParams, parseQuery, workspaceParamsSchema } from '../workspaces/workspaces.schemas.js'
import { summarize } from './summary.repository.js'

const querySchema = z.strictObject({ today: dueDateSchema })

// Bảng tổng quan của nhóm: mọi thành viên (kể cả viewer) xem được; người ngoài nhóm là 404. Chỉ đọc.
export function registerSummaryRoutes(router: Router, db: Db): void {
  router.get('/:workspaceId/summary', async (req, res) => {
    const { today } = parseQuery(querySchema, req.query)
    const { workspaceId } = parseParams(workspaceParamsSchema, req.params)
    const { user } = getAuth(res)
    if (!(await findWorkspaceForUser(db, workspaceId, user.id))) throw new ApiError('NOT_FOUND')
    const row = await summarize(db, { workspaceId, userId: user.id, today })
    res.json({
      data: {
        projects: row.projects,
        tasks: { todo: row.todo, inProgress: row.inProgress, done: row.done, total: row.todo + row.inProgress + row.done },
        overdue: row.overdue,
        unassigned: row.unassigned,
        mine: { open: row.mineOpen, overdue: row.mineOverdue },
      },
    })
  })
}
