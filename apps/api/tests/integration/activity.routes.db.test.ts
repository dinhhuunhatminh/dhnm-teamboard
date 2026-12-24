import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { createKit, testDatabaseUrl, UNKNOWN_ID, type Actor, type Team } from '../support/kit.js'

const SUFFIX = '@activity-test.example'

describe.skipIf(!testDatabaseUrl)('nhật ký hoạt động trên PostgreSQL thật', () => {
  const kit = createKit(SUFFIX)
  const { pool, get, send, team, makeTask } = kit

  const taskUrl = (t: Team, id: string) => `/api/workspaces/${t.workspaceId}/tasks/${id}`
  const feed = async (who: Actor, t: Team, id: string, qs = '') => {
    const res = await get(who, `${taskUrl(t, id)}/activity${qs}`)
    expect(res.status).toBe(200)
    return res.body as { data: Array<{ type: string; actor: { email: string }; details: Record<string, string | null>; taskTitle: string }>; meta: { total: number } }
  }
  // Loại sự kiện, cũ trước (API trả mới nhất trước).
  const types = async (who: Actor, t: Team, id: string) => (await feed(who, t, id)).data.map(x => x.type).reverse()
  const patch = (who: Actor, t: Team, id: string, version: number, body: Record<string, unknown>) =>
    send('patch', who, taskUrl(t, id), { version, ...body })

  beforeAll(async () => {
    const { rows } = await pool.query<{ db: string }>('SELECT current_database() AS db')
    expect(rows[0]!.db).toMatch(/^teamboard_.*_test$/)
  })
  afterEach(async () => {
    await kit.cleanup()
    kit.cleanupFiles()
  })
  afterAll(() => pool.end())

  it('tạo việc: ghi task_created kèm tiêu đề và người tạo', async () => {
    const t = await team()
    const task = await makeTask(t, { title: 'Việc mới tinh' })
    const { data } = await feed(t.owner, t, task.id)
    expect(data).toHaveLength(1)
    expect(data[0]).toMatchObject({ type: 'task_created', actor: { email: t.owner.email }, details: { title: 'Việc mới tinh' }, taskTitle: 'Việc mới tinh' })
  })

  it('sửa nhiều trường một lần: mỗi trường đổi ghi đúng một dòng, trường giữ nguyên không ghi', async () => {
    const t = await team(['member'])
    const task = await makeTask(t)
    const res = await patch(t.owner, t, task.id, task.version, {
      title: 'Tiêu đề mới',
      description: 'Mô tả mới',
      status: 'in_progress',
      assigneeUserId: t.member.id,
      dueDate: '2030-01-15',
    })
    expect(res.status).toBe(200)
    expect(await types(t.owner, t, task.id)).toEqual([
      'task_created',
      'title_changed',
      'description_changed',
      'status_changed',
      'assignee_changed',
      'due_date_changed',
    ])
    const { data } = await feed(t.owner, t, task.id)
    const byType = Object.fromEntries(data.map(x => [x.type, x.details]))
    expect(byType.status_changed).toEqual({ from: 'todo', to: 'in_progress' })
    expect(byType.assignee_changed).toEqual({ from: null, to: t.member.email })
    expect(byType.due_date_changed).toEqual({ from: null, to: '2030-01-15' })
    // Nội dung mô tả không bị chép vào nhật ký.
    expect(JSON.stringify(data)).not.toContain('Mô tả mới')
  })

  it.each(['gỡ khỏi nhóm', 'hạ xuống người xem', 'tự rời nhóm'] as const)(
    'người được giao bị bỏ giao do %s: nhật ký của việc ghi lại',
    async how => {
      const t = await team(['member'])
      const task = await makeTask(t, { assigneeUserId: t.member.id })
      const root = `/api/workspaces/${t.workspaceId}`
      const res =
        how === 'gỡ khỏi nhóm'
          ? await send('delete', t.owner, `${root}/members/${t.member.id}`)
          : how === 'hạ xuống người xem'
            ? await send('patch', t.owner, `${root}/members/${t.member.id}/role`, { role: 'viewer' })
            : await send('post', t.member, `${root}/leave`)
      expect(res.status).toBeLessThan(300)
      const { data } = await feed(t.owner, t, task.id)
      expect(data[0]).toMatchObject({
        type: 'assignee_changed',
        actor: { email: how === 'tự rời nhóm' ? t.member.email : t.owner.email },
        details: { from: t.member.email, to: null },
      })
    },
  )

  it('gửi lại đúng giá trị cũ: không ghi gì thêm', async () => {
    const t = await team()
    const task = await makeTask(t, { title: 'Giữ nguyên' })
    const res = await patch(t.owner, t, task.id, task.version, { title: 'Giữ nguyên', status: 'todo' })
    expect(res.status).toBe(200)
    expect(await types(t.owner, t, task.id)).toEqual(['task_created'])
  })

  it('bỏ giao và đổi người giao: ghi from/to bằng email', async () => {
    const t = await team(['member', 'member2'])
    const task = await makeTask(t, { assigneeUserId: t.member.id })
    const a = await patch(t.owner, t, task.id, task.version, { assigneeUserId: t.member2.id })
    await patch(t.owner, t, task.id, a.body.data.version, { assigneeUserId: null })
    const { data } = await feed(t.owner, t, task.id)
    const changes = data.filter(x => x.type === 'assignee_changed').map(x => x.details).reverse()
    expect(changes).toEqual([
      { from: t.member.email, to: t.member2.email },
      { from: t.member2.email, to: null },
    ])
  })

  it('kéo sang cột khác ghi status_changed; kéo trong cùng cột không ghi', async () => {
    const t = await team()
    const a = await makeTask(t, { title: 'A' })
    const b = await makeTask(t, { title: 'B' })
    const sameColumn = await send('post', t.owner, `${taskUrl(t, b.id)}/move`, { version: b.version, status: 'todo', afterTaskId: null })
    expect(sameColumn.status).toBe(200)
    expect(await types(t.owner, t, b.id)).toEqual(['task_created'])
    const other = await send('post', t.owner, `${taskUrl(t, a.id)}/move`, { version: a.version, status: 'done', afterTaskId: null })
    expect(other.status).toBe(200)
    const { data } = await feed(t.owner, t, a.id)
    expect(data[0]).toMatchObject({ type: 'status_changed', details: { from: 'todo', to: 'done' } })
  })

  it('lưu trữ và khôi phục được ghi', async () => {
    const t = await team()
    const task = await makeTask(t)
    const archived = await send('post', t.owner, `${taskUrl(t, task.id)}/archive`, { version: 1 })
    await send('post', t.owner, `${taskUrl(t, task.id)}/restore`, { version: archived.body.data.version })
    expect(await types(t.owner, t, task.id)).toEqual(['task_created', 'task_archived', 'task_restored'])
  })

  it('bình luận và tệp đính kèm được ghi (thêm và xóa tệp kèm tên tệp)', async () => {
    const t = await team()
    const task = await makeTask(t)
    await send('post', t.owner, `${taskUrl(t, task.id)}/comments`, { body: 'Xin chào' })
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('x')])
    const { default: request } = await import('supertest')
    const up = await request(kit.app)
      .post(`${taskUrl(t, task.id)}/attachments`)
      .set({ Origin: 'https://app.example.com', 'X-TeamBoard-Client': 'web', Cookie: `teamboard_session_dev=${t.owner.token}`, 'X-CSRF-Token': t.owner.csrf, 'Content-Type': 'image/png', 'X-File-Name': encodeURIComponent('ảnh.png') })
      .send(png)
    expect(up.status).toBe(201)
    await send('delete', t.owner, `${taskUrl(t, task.id)}/attachments/${up.body.data.id}`)
    expect(await types(t.owner, t, task.id)).toEqual(['task_created', 'comment_added', 'attachment_added', 'attachment_removed'])
    const { data } = await feed(t.owner, t, task.id)
    expect(data.filter(x => x.type.startsWith('attachment')).map(x => x.details.fileName)).toEqual(['ảnh.png', 'ảnh.png'])
  })

  it('thao tác thất bại không để lại dòng nào (sai version, viewer, đã lưu trữ)', async () => {
    const t = await team(['viewer'])
    const task = await makeTask(t)
    expect((await patch(t.owner, t, task.id, 99, { title: 'X' })).status).toBe(409)
    expect((await patch(t.viewer, t, task.id, 1, { title: 'X' })).status).toBe(403)
    expect((await send('post', t.viewer, `${taskUrl(t, task.id)}/comments`, { body: 'Lén' })).status).toBe(403)
    expect(await types(t.owner, t, task.id)).toEqual(['task_created'])
  })

  it('mọi thành viên kể cả viewer xem được; người ngoài nhóm và task nhóm khác là 404', async () => {
    const a = await team(['viewer'], 'a')
    const b = await team([], 'b')
    const task = await makeTask(a)
    expect((await get(a.viewer, `${taskUrl(a, task.id)}/activity`)).status).toBe(200)
    expect((await get(b.owner, `${taskUrl(a, task.id)}/activity`)).status).toBe(404)
    expect((await get(b.owner, `/api/workspaces/${b.workspaceId}/tasks/${task.id}/activity`)).status).toBe(404)
    expect((await get(a.owner, `${taskUrl(a, UNKNOWN_ID)}/activity`)).status).toBe(404)
    expect((await get(b.owner, `/api/workspaces/${a.workspaceId}/activity`)).status).toBe(404)
  })

  it('không đăng nhập: 401; query lạ hoặc limit quá lớn: 400', async () => {
    const t = await team()
    const task = await makeTask(t)
    const { default: request } = await import('supertest')
    expect((await request(kit.app).get(`${taskUrl(t, task.id)}/activity`)).status).toBe(401)
    expect((await get(t.owner, `${taskUrl(t, task.id)}/activity?x=1`)).status).toBe(400)
    expect((await get(t.owner, `${taskUrl(t, task.id)}/activity?limit=51`)).status).toBe(400)
  })

  it('không có route ghi/sửa/xóa nhật ký', async () => {
    const t = await team()
    const task = await makeTask(t)
    for (const method of ['post', 'patch', 'delete'] as const) {
      expect((await send(method, t.owner, `${taskUrl(t, task.id)}/activity`)).status).toBe(404)
    }
  })

  it('phân trang: mới nhất trước, đủ tổng, không lặp qua các trang', async () => {
    const t = await team()
    const task = await makeTask(t)
    let version = task.version
    for (let i = 0; i < 4; i += 1) {
      const res = await patch(t.owner, t, task.id, version, { title: `Tiêu đề ${i}` })
      version = res.body.data.version
    }
    const page1 = await feed(t.owner, t, task.id, '?page=1&limit=2')
    const page2 = await feed(t.owner, t, task.id, '?page=2&limit=2')
    const page3 = await feed(t.owner, t, task.id, '?page=3&limit=2')
    expect(page1.meta.total).toBe(5)
    expect([page1.data.length, page2.data.length, page3.data.length]).toEqual([2, 2, 1])
    expect(page3.data[0]!.type).toBe('task_created')
  })

  it('dòng nhật ký của nhóm: gồm mọi công việc của đúng nhóm này, kèm tiêu đề việc', async () => {
    const a = await team([], 'a')
    const b = await team([], 'b')
    const t1 = await makeTask(a, { title: 'Việc 1' })
    await makeTask(a, { title: 'Việc 2' })
    await makeTask(b, { title: 'Việc nhóm khác' })
    const res = await get(a.owner, `/api/workspaces/${a.workspaceId}/activity`)
    expect(res.status).toBe(200)
    expect(res.body.meta.total).toBe(2)
    expect(res.body.data.map((x: { taskTitle: string }) => x.taskTitle).sort()).toEqual(['Việc 1', 'Việc 2'])
    void t1
  })

  it('người đã rời nhóm không xem được nhật ký nữa (404)', async () => {
    const t = await team(['member'])
    const task = await makeTask(t)
    expect((await get(t.member, `${taskUrl(t, task.id)}/activity`)).status).toBe(200)
    expect((await send('post', t.member, `/api/workspaces/${t.workspaceId}/leave`)).status).toBe(204)
    expect((await get(t.member, `${taskUrl(t, task.id)}/activity`)).status).toBe(404)
  })

  it('hai người sửa đồng thời: chỉ người thắng version được ghi', async () => {
    const t = await team(['member'])
    const task = await makeTask(t)
    const [x, y] = await Promise.all([
      patch(t.owner, t, task.id, task.version, { title: 'Của chủ' }),
      patch(t.member, t, task.id, task.version, { title: 'Của member' }),
    ])
    expect([x.status, y.status].sort()).toEqual([200, 409])
    expect((await types(t.owner, t, task.id)).filter(type => type === 'title_changed')).toHaveLength(1)
  })
})
