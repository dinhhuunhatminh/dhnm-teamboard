import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { createKit, testDatabaseUrl, UNKNOWN_ID, type Actor, type Team } from '../support/kit.js'

const SUFFIX = '@comments-test.example'

describe.skipIf(!testDatabaseUrl)('bình luận trên PostgreSQL thật', () => {
  const kit = createKit(SUFFIX)
  const { pool, get, send, team, makeTask } = kit

  const url = (t: Team, taskId: string, commentId?: string) =>
    `/api/workspaces/${t.workspaceId}/tasks/${taskId}/comments${commentId ? `/${commentId}` : ''}`
  const comment = async (t: Team, taskId: string, body = 'Bình luận đầu', by: Actor = t.owner) => {
    const res = await send('post', by, url(t, taskId), { body })
    expect(res.status).toBe(201)
    return res.body.data as { id: string; body: string }
  }

  beforeAll(async () => {
    const { rows } = await pool.query<{ db: string }>('SELECT current_database() AS db')
    expect(rows[0]!.db).toMatch(/^teamboard_.*_test$/)
  })
  afterEach(() => kit.cleanup())
  afterAll(() => pool.end())

  describe('tạo và xem', () => {
    it.each(['owner', 'admin', 'member'] as const)('%s bình luận được: 201, cắt khoảng trắng, có tác giả', async who => {
      const t = await team(['admin', 'member'])
      const task = await makeTask(t)
      const author = who === 'owner' ? t.owner : t[who]
      const res = await send('post', author, url(t, task.id), { body: '  Xin chào  ' })
      expect(res.status).toBe(201)
      expect(res.body.data).toMatchObject({ taskId: task.id, body: 'Xin chào', editedAt: null, author: { id: author.id, email: author.email } })
    })

    it('viewer đọc được nhưng không viết được (403)', async () => {
      const t = await team(['viewer'])
      const task = await makeTask(t)
      await comment(t, task.id)
      expect((await get(t.viewer, url(t, task.id))).body.data).toHaveLength(1)
      expect((await send('post', t.viewer, url(t, task.id), { body: 'Lén' })).status).toBe(403)
    })

    it('người ngoài nhóm nhận 404 giống nhóm không tồn tại, cả khi xem và khi viết', async () => {
      const t = await team()
      const task = await makeTask(t)
      const outsider = await kit.actor('ngoai')
      expect((await get(outsider, url(t, task.id))).status).toBe(404)
      expect((await send('post', outsider, url(t, task.id), { body: 'x' })).status).toBe(404)
    })

    it('task của nhóm khác hoặc không tồn tại: 404', async () => {
      const a = await team()
      const taskA = await makeTask(a)
      const b = await team([], 'b')
      // Dùng id task của nhóm A qua đường dẫn nhóm B.
      expect((await get(b.owner, url(b, taskA.id))).status).toBe(404)
      expect((await send('post', b.owner, url(b, taskA.id), { body: 'x' })).status).toBe(404)
      expect((await get(a.owner, url(a, UNKNOWN_ID))).status).toBe(404)
    })

    it('danh sách: cũ trước, phân trang đúng, không lẫn task khác', async () => {
      const t = await team()
      const one = await makeTask(t, { title: 'Một' })
      const two = await makeTask(t, { title: 'Hai' })
      for (const text of ['c1', 'c2', 'c3']) await comment(t, one.id, text)
      await comment(t, two.id, 'khác task')
      const first = await get(t.owner, `${url(t, one.id)}?page=1&limit=2`)
      expect(first.body.data.map((c: { body: string }) => c.body)).toEqual(['c1', 'c2'])
      expect(first.body.meta).toEqual({ page: 1, limit: 2, total: 3, totalPages: 2 })
      const second = await get(t.owner, `${url(t, one.id)}?page=2&limit=2`)
      expect(second.body.data.map((c: { body: string }) => c.body)).toEqual(['c3'])
    })

    it.each([
      ['rỗng', ''],
      ['toàn khoảng trắng', '   '],
      ['quá 2000 ký tự', 'a'.repeat(2001)],
    ])('nội dung %s bị từ chối 400', async (_name, body) => {
      const t = await team()
      const task = await makeTask(t)
      const res = await send('post', t.owner, url(t, task.id), { body })
      expect(res.status).toBe(400)
      expect(res.body.error.code).toBe('VALIDATION_ERROR')
    })

    it('đúng 2000 ký tự (emoji) hợp lệ; field lạ bị từ chối', async () => {
      const t = await team()
      const task = await makeTask(t)
      expect((await send('post', t.owner, url(t, task.id), { body: '😀'.repeat(2000) })).status).toBe(201)
      expect((await send('post', t.owner, url(t, task.id), { body: 'x', authorId: UNKNOWN_ID })).status).toBe(400)
    })

    it('nội dung lưu nguyên văn, không bị diễn giải HTML', async () => {
      const t = await team()
      const task = await makeTask(t)
      const html = '<img src=x onerror=alert(1)> & "ok"'
      const created = await comment(t, task.id, html)
      expect(created.body).toBe(html)
    })
  })

  describe('sửa và xóa', () => {
    it('tác giả sửa được: editedAt được đặt; người khác (kể cả owner) sửa bị 403', async () => {
      const t = await team(['member'])
      const task = await makeTask(t)
      const mine = await comment(t, task.id, 'Của member', t.member)
      const edited = await send('patch', t.member, url(t, task.id, mine.id), { body: 'Đã sửa' })
      expect(edited.status).toBe(200)
      expect(edited.body.data).toMatchObject({ body: 'Đã sửa' })
      expect(edited.body.data.editedAt).not.toBeNull()
      expect((await send('patch', t.owner, url(t, task.id, mine.id), { body: 'Owner sửa hộ' })).status).toBe(403)
    })

    it('tác giả xóa được; admin/owner xóa được bình luận người khác; member khác không xóa được', async () => {
      const t = await team(['admin', 'member', 'member2'])
      const task = await makeTask(t)
      const c1 = await comment(t, task.id, 'c1', t.member)
      const c2 = await comment(t, task.id, 'c2', t.member)
      const c3 = await comment(t, task.id, 'c3', t.member)
      expect((await send('delete', t.member2, url(t, task.id, c1.id))).status).toBe(403)
      expect((await send('delete', t.member, url(t, task.id, c1.id))).status).toBe(204)
      expect((await send('delete', t.admin, url(t, task.id, c2.id))).status).toBe(204)
      expect((await send('delete', t.owner, url(t, task.id, c3.id))).status).toBe(204)
      expect((await get(t.owner, url(t, task.id))).body.data).toHaveLength(0)
      // Xóa mềm: dòng vẫn còn trong database.
      expect((await pool.query('SELECT count(*)::int AS n FROM task_comments WHERE deleted_at IS NOT NULL')).rows[0].n).toBe(3)
    })

    it('bình luận đã xóa: không sửa, không xóa lại được (404)', async () => {
      const t = await team()
      const task = await makeTask(t)
      const c = await comment(t, task.id)
      expect((await send('delete', t.owner, url(t, task.id, c.id))).status).toBe(204)
      expect((await send('delete', t.owner, url(t, task.id, c.id))).status).toBe(404)
      expect((await send('patch', t.owner, url(t, task.id, c.id), { body: 'x' })).status).toBe(404)
    })

    it('bình luận không thuộc task trong đường dẫn: 404', async () => {
      const t = await team()
      const one = await makeTask(t)
      const two = await makeTask(t)
      const c = await comment(t, one.id)
      expect((await send('patch', t.owner, url(t, two.id, c.id), { body: 'x' })).status).toBe(404)
      expect((await send('delete', t.owner, url(t, two.id, c.id))).status).toBe(404)
    })

    it('tác giả bị hạ xuống viewer: không sửa, không xóa được bình luận cũ của mình', async () => {
      const t = await team(['member'])
      const task = await makeTask(t)
      const c = await comment(t, task.id, 'cũ', t.member)
      await send('patch', t.owner, `/api/workspaces/${t.workspaceId}/members/${t.member.id}/role`, { role: 'viewer' })
      expect((await send('patch', t.member, url(t, task.id, c.id), { body: 'mới' })).status).toBe(403)
      expect((await send('delete', t.member, url(t, task.id, c.id))).status).toBe(403)
    })

    it('tác giả rời nhóm: bình luận vẫn còn và hiện đúng email', async () => {
      const t = await team(['member'])
      const task = await makeTask(t)
      await comment(t, task.id, 'để lại', t.member)
      expect((await send('post', t.member, `/api/workspaces/${t.workspaceId}/leave`)).status).toBe(204)
      const list = await get(t.owner, url(t, task.id))
      expect(list.body.data[0]).toMatchObject({ body: 'để lại', author: { email: t.member.email } })
    })
  })

  describe('trạng thái lưu trữ', () => {
    it('task lưu trữ: không thêm/sửa/xóa (409 TASK_ARCHIVED) nhưng vẫn đọc được', async () => {
      const t = await team()
      const task = await makeTask(t)
      const c = await comment(t, task.id)
      await send('post', t.owner, `/api/workspaces/${t.workspaceId}/tasks/${task.id}/archive`, { version: 1 })
      expect((await get(t.owner, url(t, task.id))).body.data).toHaveLength(1)
      for (const res of [
        await send('post', t.owner, url(t, task.id), { body: 'x' }),
        await send('patch', t.owner, url(t, task.id, c.id), { body: 'x' }),
        await send('delete', t.owner, url(t, task.id, c.id)),
      ]) {
        expect(res.status).toBe(409)
        expect(res.body.error.code).toBe('TASK_ARCHIVED')
      }
    })

    it('project lưu trữ: 409 PROJECT_ARCHIVED; nhóm lưu trữ: 409 WORKSPACE_ARCHIVED', async () => {
      const t = await team()
      const task = await makeTask(t)
      await send('post', t.owner, `/api/workspaces/${t.workspaceId}/projects/${t.projectId}/archive`, { version: 1 })
      const projectRes = await send('post', t.owner, url(t, task.id), { body: 'x' })
      expect(projectRes.body.error.code).toBe('PROJECT_ARCHIVED')
      await send('post', t.owner, `/api/workspaces/${t.workspaceId}/archive`)
      const workspaceRes = await send('post', t.owner, url(t, task.id), { body: 'x' })
      expect(workspaceRes.body.error.code).toBe('WORKSPACE_ARCHIVED')
    })
  })

  describe('đồng thời', () => {
    it('ĐUA: 10 bình luận cùng lúc đều được ghi, không mất cái nào', async () => {
      const t = await team(['member'])
      const task = await makeTask(t)
      const results = await Promise.all(
        Array.from({ length: 10 }, (_, i) => send('post', i % 2 ? t.member : t.owner, url(t, task.id), { body: `c${i}` })),
      )
      expect(results.every(r => r.status === 201)).toBe(true)
      expect((await get(t.owner, `${url(t, task.id)}?limit=100`)).body.meta.total).toBe(10)
    })

    it('ĐUA: member bị hạ xuống viewer đồng thời với bình luận: không có bình luận của viewer sau đó', async () => {
      for (let round = 0; round < 4; round += 1) {
        const t = await team(['member'])
        const task = await makeTask(t)
        const [created, demoted] = await Promise.all([
          send('post', t.member, url(t, task.id), { body: `vòng ${round}` }),
          send('patch', t.owner, `/api/workspaces/${t.workspaceId}/members/${t.member.id}/role`, { role: 'viewer' }),
        ])
        expect(demoted.status).toBe(200)
        expect([201, 403]).toContain(created.status)
        const after = await send('post', t.member, url(t, task.id), { body: 'sau khi bị hạ' })
        expect(after.status).toBe(403)
        await kit.cleanup()
      }
    })
  })
})
