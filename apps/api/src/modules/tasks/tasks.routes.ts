import type { PageMeta } from '@teamboard/contracts'
import type { Router } from 'express'
import type { Db } from '../../db/client.js'
import { parseWith } from '../../lib/validate.js'
import { getAuth } from '../../middleware/session.js'
import { emptyQuerySchema, parseParams, parseQuery } from '../workspaces/workspaces.schemas.js'
import { toTask } from './tasks.dto.js'
import {
  createTaskBodySchema,
  listTasksQuerySchema,
  moveTaskBodySchema,
  projectScopeParamsSchema,
  taskParamsSchema,
  updateTaskBodySchema,
  versionBodySchema,
  workspaceParamsSchema,
} from './tasks.schemas.js'
import {
  archiveTask,
  createTask,
  getTask,
  listWorkspaceTasks,
  moveTask,
  restoreTask,
  updateTaskDetails,
} from './tasks.service.js'

// Gắn route task vào router workspace (đã có loadSession, requireAuth, requireCsrf phía trên).
export function registerTaskRoutes(router: Router, db: Db): void {
  const page = (query: { page: number; limit: number }, total: number): PageMeta => ({
    page: query.page,
    limit: query.limit,
    total,
    totalPages: Math.ceil(total / query.limit),
  })

  router.get('/:workspaceId/projects/:projectId/tasks', async (req, res) => {
    const query = parseQuery(listTasksQuerySchema, req.query)
    const { workspaceId, projectId } = parseParams(projectScopeParamsSchema, req.params)
    const { user } = getAuth(res)
    const { items, total } = await listWorkspaceTasks(db, { userId: user.id, workspaceId, projectId, query })
    res.json({ data: items.map(toTask), meta: page(query, total) })
  })

  router.post('/:workspaceId/projects/:projectId/tasks', async (req, res) => {
    parseQuery(emptyQuerySchema, req.query)
    const { workspaceId, projectId } = parseParams(projectScopeParamsSchema, req.params)
    const body = parseWith(createTaskBodySchema, req.body)
    const { user } = getAuth(res)
    const task = await createTask(db, { userId: user.id, workspaceId, projectId, ...body })
    res.status(201).json({ data: toTask(task) })
  })

  router.get('/:workspaceId/tasks', async (req, res) => {
    const query = parseQuery(listTasksQuerySchema, req.query)
    const { workspaceId } = parseParams(workspaceParamsSchema, req.params)
    const { user } = getAuth(res)
    const { items, total } = await listWorkspaceTasks(db, { userId: user.id, workspaceId, query })
    res.json({ data: items.map(toTask), meta: page(query, total) })
  })

  router.get('/:workspaceId/tasks/:taskId', async (req, res) => {
    parseQuery(emptyQuerySchema, req.query)
    const { workspaceId, taskId } = parseParams(taskParamsSchema, req.params)
    const { user } = getAuth(res)
    res.json({ data: toTask(await getTask(db, user.id, workspaceId, taskId)) })
  })

  router.patch('/:workspaceId/tasks/:taskId', async (req, res) => {
    const { workspaceId, taskId } = parseParams(taskParamsSchema, req.params)
    const body = parseWith(updateTaskBodySchema, req.body)
    const { user } = getAuth(res)
    res.json({ data: toTask(await updateTaskDetails(db, { userId: user.id, workspaceId, taskId, ...body })) })
  })

  router.post('/:workspaceId/tasks/:taskId/move', async (req, res) => {
    const { workspaceId, taskId } = parseParams(taskParamsSchema, req.params)
    const body = parseWith(moveTaskBodySchema, req.body)
    const { user } = getAuth(res)
    res.json({ data: toTask(await moveTask(db, { userId: user.id, workspaceId, taskId, ...body })) })
  })

  router.post('/:workspaceId/tasks/:taskId/archive', async (req, res) => {
    const { workspaceId, taskId } = parseParams(taskParamsSchema, req.params)
    const { version } = parseWith(versionBodySchema, req.body)
    const { user } = getAuth(res)
    res.json({ data: toTask(await archiveTask(db, { userId: user.id, workspaceId, taskId, version })) })
  })

  router.post('/:workspaceId/tasks/:taskId/restore', async (req, res) => {
    const { workspaceId, taskId } = parseParams(taskParamsSchema, req.params)
    const { version } = parseWith(versionBodySchema, req.body)
    const { user } = getAuth(res)
    res.json({ data: toTask(await restoreTask(db, { userId: user.id, workspaceId, taskId, version })) })
  })
}
