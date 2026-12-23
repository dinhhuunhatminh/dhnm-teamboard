import { Router } from 'express'
import type { Db } from '../../db/client.js'
import { parseWith } from '../../lib/validate.js'
import { getAuth, loadSession, requireAuth, requireCsrf } from '../../middleware/session.js'
import { emptyBodySchema, emptyQuerySchema, parseParams, parseQuery } from '../workspaces/workspaces.schemas.js'
import { toNotification } from './notifications.dto.js'
import { listNotificationsQuerySchema, notificationParamsSchema } from './notifications.schemas.js'
import {
  getUnreadCount,
  listMyNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from './notifications.service.js'

// Thông báo là của riêng từng người: không có workspaceId trên đường dẫn, mọi truy vấn luôn lọc theo người đang đăng nhập.
export function notificationsRouter(options: { db: Db; cookieName: string }): Router {
  const { db } = options
  const router = Router()
  router.use(loadSession({ db, cookieName: options.cookieName }), requireAuth, requireCsrf)

  router.get('/', async (req, res) => {
    const query = parseQuery(listNotificationsQuerySchema, req.query)
    const { user } = getAuth(res)
    const { items, total } = await listMyNotifications(db, {
      userId: user.id,
      unreadOnly: query.status === 'unread',
      page: query.page,
      limit: query.limit,
    })
    res.json({
      data: items.map(toNotification),
      meta: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) },
    })
  })

  router.get('/unread-count', async (req, res) => {
    parseQuery(emptyQuerySchema, req.query)
    const { user } = getAuth(res)
    res.json({ data: { count: await getUnreadCount(db, user.id) } })
  })

  router.post('/read-all', async (req, res) => {
    parseWith(emptyBodySchema, req.body)
    const { user } = getAuth(res)
    await markAllNotificationsRead(db, user.id)
    res.status(204).end()
  })

  router.post('/:notificationId/read', async (req, res) => {
    const { notificationId } = parseParams(notificationParamsSchema, req.params)
    parseWith(emptyBodySchema, req.body)
    const { user } = getAuth(res)
    await markNotificationRead(db, user.id, notificationId)
    res.status(204).end()
  })

  return router
}
