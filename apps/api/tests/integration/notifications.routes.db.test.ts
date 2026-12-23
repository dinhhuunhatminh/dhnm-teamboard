import request from 'supertest'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { createKit, testDatabaseUrl, UNKNOWN_ID, type Actor, type Team } from '../support/kit.js'

const SUFFIX = '@notif-test.example'

describe.skipIf(!testDatabaseUrl)('thông báo trên PostgreSQL thật', () => {
  const kit = createKit(SUFFIX)
  const { pool, get, send, team, makeTask } = kit

  const list = async (who: Actor, query = '') => (await get(who, `/api/notifications${query}`)).body
  const unread = async (who: Actor) => (await get(who, '/api/notifications/unread-count')).body.data.count as number
  const taskUrl = (t: Team, id: string) => `/api/workspaces/${t.workspaceId}/tasks/${id}`
  const comment = (t: Team, taskId: string, by: Actor, body = 'Bình luận') =>
    send('post', by, `${taskUrl(t, taskId)}/comments`, { body })
  const total = async () => (await pool.query('SELECT count(*)::int AS n FROM notifications n JOIN users u ON u.id = n.recipient_id WHERE u.email LIKE $1', [`%${SUFFIX}`])).rows[0].n as number

  beforeAll(async () => {
    const { rows } = await pool.query<{ db: string }>('SELECT current_database() AS db')
    expect(rows[0]!.db).toMatch(/^teamboard_.*_test$/)
  })
  afterEach(() => kit.cleanup())
  afterAll(() => pool.end())

  describe('khi được giao việc', () => {
    it('tạo việc giao cho member: member nhận 1 thông báo task_assigned đủ thông tin; owner không nhận', async () => {
      const t = await team(['member'])
      const task = await makeTask(t, { title: 'Báo cáo', assigneeUserId: t.member.id })
      const body = await list(t.member)
      expect(body.data).toHaveLength(1)
      expect(body.data[0]).toMatchObject({
        type: 'task_assigned',
        workspaceId: t.workspaceId,
        taskId: task.id,
        taskTitle: 'Báo cáo',
        projectId: t.projectId,
        projectName: 'Dự án A',
        actor: { id: t.owner.id, email: t.owner.email },
        readAt: null,
      })
      expect((await list(t.owner)).data).toHaveLength(0)
    })

    it('tự giao cho mình, không giao ai: không có thông báo', async () => {
      const t = await team(['member'])
      await makeTask(t, { assigneeUserId: t.member.id }, t.member)
      await makeTask(t)
      expect(await total()).toBe(0)
    })

    it('sửa việc: giao cho người MỚI thì báo người đó; giữ nguyên, đổi trường khác hoặc bỏ giao thì không báo', async () => {
      const t = await team(['member', 'member2'])
      const task = await makeTask(t)
      expect((await send('patch', t.owner, taskUrl(t, task.id), { version: 1, assigneeUserId: t.member.id })).status).toBe(200)
      expect(await unread(t.member)).toBe(1)
      // Giao lại đúng người cũ + đổi tiêu đề: không báo thêm.
      await send('patch', t.owner, taskUrl(t, task.id), { version: 2, assigneeUserId: t.member.id, title: 'Mới' })
      expect(await unread(t.member)).toBe(1)
      // Đổi sang người khác: báo người mới, người cũ không bị báo thêm.
      await send('patch', t.owner, taskUrl(t, task.id), { version: 3, assigneeUserId: t.member2.id })
      expect(await unread(t.member2)).toBe(1)
      expect(await unread(t.member)).toBe(1)
      // Bỏ giao: không báo ai.
      await send('patch', t.owner, taskUrl(t, task.id), { version: 4, assigneeUserId: null })
      expect(await total()).toBe(2)
    })

    it('thao tác thất bại không để lại thông báo ma (giao cho viewer, version cũ)', async () => {
      const t = await team(['viewer', 'member'])
      expect((await send('post', t.owner, `/api/workspaces/${t.workspaceId}/projects/${t.projectId}/tasks`, { title: 'X', assigneeUserId: t.viewer.id })).status).toBe(400)
      const task = await makeTask(t)
      expect((await send('patch', t.owner, taskUrl(t, task.id), { version: 9, assigneeUserId: t.member.id })).status).toBe(409)
      expect(await total()).toBe(0)
    })
  })

  describe('khi có bình luận', () => {
    it('báo cho người được giao và người tạo, không báo cho tác giả; mỗi người một lần', async () => {
      const t = await team(['member', 'member2'])
      const task = await makeTask(t, { assigneeUserId: t.member.id }) // owner tạo, member được giao
      await kit.pool.query('DELETE FROM notifications') // bỏ thông báo giao việc để đếm riêng bình luận
      expect((await comment(t, task.id, t.member2)).status).toBe(201)
      expect((await list(t.owner)).data[0]).toMatchObject({ type: 'comment_added', actor: { id: t.member2.id } })
      expect((await list(t.member)).data[0]).toMatchObject({ type: 'comment_added' })
      expect(await unread(t.member2)).toBe(0)
    })

    it('tác giả đồng thời là người tạo và người được giao: không ai được báo', async () => {
      const t = await team(['member'])
      const task = await makeTask(t, { assigneeUserId: t.member.id }, t.member)
      await comment(t, task.id, t.member)
      expect(await total()).toBe(0)
    })

    it('người tạo đã rời nhóm thì bị bỏ qua, không lỗi', async () => {
      const t = await team(['member', 'member2'])
      const task = await makeTask(t, { assigneeUserId: t.member2.id }, t.member)
      await kit.pool.query('DELETE FROM notifications')
      // member rời nhóm: việc của họ vẫn còn (created_by) nhưng họ không còn là thành viên.
      expect((await send('post', t.member, `/api/workspaces/${t.workspaceId}/leave`)).status).toBe(204)
      expect((await comment(t, task.id, t.owner)).status).toBe(201)
      expect(await unread(t.member2)).toBe(1)
      expect(await total()).toBe(1)
    })

    it('bình luận bị từ chối (task lưu trữ) không tạo thông báo', async () => {
      const t = await team(['member'])
      const task = await makeTask(t, { assigneeUserId: t.member.id })
      await kit.pool.query('DELETE FROM notifications')
      await send('post', t.owner, `${taskUrl(t, task.id)}/archive`, { version: 1 })
      expect((await comment(t, task.id, t.owner)).status).toBe(409)
      expect(await total()).toBe(0)
    })

    it('ĐUA: 10 bình luận cùng lúc: người được giao nhận đủ 10 thông báo', async () => {
      const t = await team(['member'])
      const task = await makeTask(t, { assigneeUserId: t.member.id })
      await kit.pool.query('DELETE FROM notifications')
      const results = await Promise.all(Array.from({ length: 10 }, (_, i) => comment(t, task.id, t.owner, `c${i}`)))
      expect(results.every(r => r.status === 201)).toBe(true)
      expect(await unread(t.member)).toBe(10)
    })
  })

  describe('danh sách, đếm và đánh dấu đã đọc', () => {
    it('mới nhất trước, phân trang đúng, lọc chưa đọc', async () => {
      const t = await team(['member'])
      for (const title of ['Một', 'Hai', 'Ba']) await makeTask(t, { title, assigneeUserId: t.member.id })
      const page1 = await list(t.member, '?page=1&limit=2')
      expect(page1.data.map((n: { taskTitle: string }) => n.taskTitle)).toEqual(['Ba', 'Hai'])
      expect(page1.meta).toEqual({ page: 1, limit: 2, total: 3, totalPages: 2 })
      const id = page1.data[0].id as string
      expect((await send('post', t.member, `/api/notifications/${id}/read`)).status).toBe(204)
      const onlyUnread = await list(t.member, '?status=unread')
      expect(onlyUnread.data.map((n: { taskTitle: string }) => n.taskTitle)).toEqual(['Hai', 'Một'])
      expect(await unread(t.member)).toBe(2)
    })

    it('đánh dấu đã đọc lặp lại vẫn 204 và giữ mốc đọc đầu tiên', async () => {
      const t = await team(['member'])
      await makeTask(t, { assigneeUserId: t.member.id })
      const id = (await list(t.member)).data[0].id as string
      await send('post', t.member, `/api/notifications/${id}/read`)
      const first = (await list(t.member)).data[0].readAt as string
      expect((await send('post', t.member, `/api/notifications/${id}/read`)).status).toBe(204)
      expect((await list(t.member)).data[0].readAt).toBe(first)
    })

    it('đọc tất cả: chỉ của mình, người khác không bị ảnh hưởng', async () => {
      const t = await team(['member', 'member2'])
      await makeTask(t, { assigneeUserId: t.member.id })
      await makeTask(t, { assigneeUserId: t.member2.id })
      expect((await send('post', t.member, '/api/notifications/read-all')).status).toBe(204)
      expect(await unread(t.member)).toBe(0)
      expect(await unread(t.member2)).toBe(1)
    })

    it('thông báo của người khác hoặc không tồn tại: 404 và không bị đánh dấu', async () => {
      const t = await team(['member'])
      await makeTask(t, { assigneeUserId: t.member.id })
      const id = (await list(t.member)).data[0].id as string
      expect((await send('post', t.owner, `/api/notifications/${id}/read`)).status).toBe(404)
      expect((await send('post', t.member, `/api/notifications/${UNKNOWN_ID}/read`)).status).toBe(404)
      expect(await unread(t.member)).toBe(1)
    })

    it('mỗi người chỉ thấy thông báo của chính mình', async () => {
      const t = await team(['member', 'member2'])
      await makeTask(t, { assigneeUserId: t.member.id })
      expect((await list(t.member2)).data).toHaveLength(0)
      expect((await list(t.owner)).data).toHaveLength(0)
    })

    it('bị gỡ khỏi nhóm: thông báo của nhóm đó biến mất khỏi danh sách và số đếm, không đánh dấu đọc được', async () => {
      const t = await team(['member'])
      await makeTask(t, { title: 'Bí mật', assigneeUserId: t.member.id })
      const id = (await list(t.member)).data[0].id as string
      await send('delete', t.owner, `/api/workspaces/${t.workspaceId}/members/${t.member.id}`)
      expect((await list(t.member)).data).toHaveLength(0)
      expect(await unread(t.member)).toBe(0)
      expect((await send('post', t.member, `/api/notifications/${id}/read`)).status).toBe(404)
    })
  })

  describe('bảo mật và dữ liệu sai', () => {
    it('chưa đăng nhập: 401 ở mọi route', async () => {
      for (const res of [
        await request(kit.app).get('/api/notifications'),
        await request(kit.app).get('/api/notifications/unread-count'),
      ]) expect(res.status).toBe(401)
    })

    it('route ghi thiếu CSRF: 403', async () => {
      const t = await team(['member'])
      await makeTask(t, { assigneeUserId: t.member.id })
      const id = (await list(t.member)).data[0].id as string
      const res = await request(kit.app)
        .post(`/api/notifications/${id}/read`)
        .set({ Origin: 'https://app.example.com', 'X-TeamBoard-Client': 'web', 'Content-Type': 'application/json', Cookie: `teamboard_session_dev=${t.member.token}` })
        .send({})
      expect(res.status).toBe(403)
      expect(await unread(t.member)).toBe(1)
    })

    it.each([
      ['status lạ', '?status=abc'],
      ['limit quá lớn', '?limit=1000'],
      ['page = 0', '?page=0'],
      ['tham số lạ', '?x=1'],
    ])('query sai (%s): 400', async (_name, query) => {
      const t = await team()
      const res = await get(t.owner, `/api/notifications${query}`)
      expect(res.status).toBe(400)
    })

    it('id không phải UUID và body có field lạ: 400', async () => {
      const t = await team()
      expect((await send('post', t.owner, '/api/notifications/abc/read')).status).toBe(400)
      expect((await send('post', t.owner, '/api/notifications/read-all', { x: 1 })).status).toBe(400)
    })
  })
})
