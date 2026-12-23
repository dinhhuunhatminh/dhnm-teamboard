import type { PageMeta } from '@teamboard/contracts'
import type { Router } from 'express'
import type { Db } from '../../db/client.js'
import { parseWith } from '../../lib/validate.js'
import { getAuth } from '../../middleware/session.js'
import { emptyQuerySchema, parseParams, parseQuery } from '../workspaces/workspaces.schemas.js'
import { toProject } from './projects.dto.js'
import {
  createProjectBodySchema,
  listProjectsQuerySchema,
  projectParamsSchema,
  projectsParamsSchema,
  updateProjectBodySchema,
  versionBodySchema,
} from './projects.schemas.js'
import {
  archiveProject,
  createProject,
  getProject,
  listWorkspaceProjects,
  restoreProject,
  updateProjectDetails,
} from './projects.service.js'

// Gắn route project vào router workspace (đã có loadSession, requireAuth, requireCsrf phía trên).
export function registerProjectRoutes(router: Router, db: Db): void {
  router.get('/:workspaceId/projects', async (req, res) => {
    const query = parseQuery(listProjectsQuerySchema, req.query)
    const { workspaceId } = parseParams(projectsParamsSchema, req.params)
    const { user } = getAuth(res)
    const { items, total } = await listWorkspaceProjects(db, user.id, workspaceId, query)
    const meta: PageMeta = { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) }
    res.json({ data: items.map(toProject), meta })
  })

  router.post('/:workspaceId/projects', async (req, res) => {
    parseQuery(emptyQuerySchema, req.query)
    const { workspaceId } = parseParams(projectsParamsSchema, req.params)
    const body = parseWith(createProjectBodySchema, req.body)
    const { user } = getAuth(res)
    const project = await createProject(db, { userId: user.id, workspaceId, ...body })
    res.status(201).json({ data: toProject(project) })
  })

  router.get('/:workspaceId/projects/:projectId', async (req, res) => {
    parseQuery(emptyQuerySchema, req.query)
    const { workspaceId, projectId } = parseParams(projectParamsSchema, req.params)
    const { user } = getAuth(res)
    res.json({ data: toProject(await getProject(db, user.id, workspaceId, projectId)) })
  })

  router.patch('/:workspaceId/projects/:projectId', async (req, res) => {
    const { workspaceId, projectId } = parseParams(projectParamsSchema, req.params)
    const body = parseWith(updateProjectBodySchema, req.body)
    const { user } = getAuth(res)
    const project = await updateProjectDetails(db, { userId: user.id, workspaceId, projectId, ...body })
    res.json({ data: toProject(project) })
  })

  router.post('/:workspaceId/projects/:projectId/archive', async (req, res) => {
    const { workspaceId, projectId } = parseParams(projectParamsSchema, req.params)
    const { version } = parseWith(versionBodySchema, req.body)
    const { user } = getAuth(res)
    res.json({ data: toProject(await archiveProject(db, { userId: user.id, workspaceId, projectId, version })) })
  })

  router.post('/:workspaceId/projects/:projectId/restore', async (req, res) => {
    const { workspaceId, projectId } = parseParams(projectParamsSchema, req.params)
    const { version } = parseWith(versionBodySchema, req.body)
    const { user } = getAuth(res)
    res.json({ data: toProject(await restoreProject(db, { userId: user.id, workspaceId, projectId, version })) })
  })
}

