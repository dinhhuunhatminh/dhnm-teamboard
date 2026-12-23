import request from 'supertest'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { createKit, testDatabaseUrl, type Team } from '../support/kit.js'

const SUFFIX = '@summary-test.example'
const TODAY = '2030-06-15'

describe.skipIf(!testDatabaseUrl)('bảng tổng quan nhóm trên PostgreSQL thật', () => {
  const kit = createKit(SUFFIX)
  const { pool, get, send, team, makeTask } = kit

  const summary = async (who: Parameters<typeof get>[0], t: Team, today = TODAY) => {
    const res = await get(who, `/api/workspaces/${t.workspaceId}/summary?today=${today}`)
    expect(res.status).toBe(200)
    return res.body.data as {
      projects: number
      tasks: { todo: number; inProgress: number; done: number; total: number }
      overdue: number
      unassigned: number
      mine: { open: number; overdue: number }
    }
  }

  beforeAll(async () => {
    const { rows } = await pool.query<{ db: string }>('SELECT current_database() AS db')
    expect(rows[0]!.db).toMatch(/^teamboard_.*_test$/)
  })
  afterEach(() => kit.cleanup())
  afterAll(() => pool.end())

  it('nhóm trống: mọi số bằng 0, có 1 dự án', async () => {
    const t = await team()
    expect(await summary(t.owner, t)).toEqual({
      projects: 1,
      tasks: { todo: 0, inProgress: 0, done: 0, total: 0 },
      overdue: 0,
      unassigned: 0,
      mine: { open: 0, overdue: 0 },
    })
  })

  it('đếm đúng theo trạng thái, quá hạn, chưa giao và việc của tôi', async () => {
    const t = await team(['member'])
    await makeTask(t, { title: 'A', status: 'todo' }) // chưa giao, mở
    await makeTask(t, { title: 'B', status: 'in_progress', assigneeUserId: t.member.id, dueDate: '2030-06-01' }) // quá hạn, của member
    await makeTask(t, { title: 'C', status: 'done', assigneeUserId: t.member.id, dueDate: '2030-06-01' }) // đã xong: không quá hạn
    await makeTask(t, { title: 'D', status: 'todo', assigneeUserId: t.owner.id, dueDate: TODAY }) // đúng hôm nay: chưa quá hạn
    await makeTask(t, { title: 'E', status: 'todo', assigneeUserId: t.owner.id, dueDate: '2030-06-14' }) // hôm qua: quá hạn, của chủ
    await makeTask(t, { title: 'F', status: 'done' }) // xong và chưa giao: không tính vào "chưa giao"
    const owner = await summary(t.owner, t)
    expect(owner).toMatchObject({
      tasks: { todo: 3, inProgress: 1, done: 2, total: 6 },
      overdue: 2,
      unassigned: 1,
      mine: { open: 2, overdue: 1 },
    })
    expect((await summary(t.member, t)).mine).toEqual({ open: 1, overdue: 1 })
  })

  it('ranh giới ngày: hạn đúng hôm nay không quá hạn, hôm qua thì quá hạn; today khác thì kết quả khác', async () => {
    const t = await team()
    await makeTask(t, { dueDate: '2030-06-15' })
    expect((await summary(t.owner, t, '2030-06-15')).overdue).toBe(0)
    expect((await summary(t.owner, t, '2030-06-16')).overdue).toBe(1)
    expect((await summary(t.owner, t, '2030-06-14')).overdue).toBe(0)
  })

  it('không tính việc đã lưu trữ và việc của dự án đã lưu trữ; dự án lưu trữ không tính vào số dự án', async () => {
    const t = await team()
    const a = await makeTask(t, { title: 'Còn' })
    const b = await makeTask(t, { title: 'Lưu trữ' })
    await send('post', t.owner, `/api/workspaces/${t.workspaceId}/tasks/${b.id}/archive`, { version: b.version })
    expect((await summary(t.owner, t)).tasks.total).toBe(1)
    const other = await send('post', t.owner, `/api/workspaces/${t.workspaceId}/projects`, { name: 'Dự án B' })
    const taskInB = await send('post', t.owner, `/api/workspaces/${t.workspaceId}/projects/${other.body.data.id}/tasks`, { title: 'Trong B' })
    expect(taskInB.status).toBe(201)
    expect((await summary(t.owner, t)).tasks.total).toBe(2)
    await send('post', t.owner, `/api/workspaces/${t.workspaceId}/projects/${other.body.data.id}/archive`, { version: other.body.data.version })
    const after = await summary(t.owner, t)
    expect(after.tasks.total).toBe(1)
    expect(after.projects).toBe(1)
    void a
  })

  it('chỉ tính nhóm của mình, không lẫn việc nhóm khác', async () => {
    const a = await team([], 'a')
    const b = await team([], 'b')
    await makeTask(a)
    await makeTask(a)
    await makeTask(b)
    expect((await summary(a.owner, a)).tasks.total).toBe(2)
    expect((await summary(b.owner, b)).tasks.total).toBe(1)
  })

  it('viewer xem được; người ngoài nhóm và không đăng nhập bị chặn', async () => {
    const t = await team(['viewer'])
    await makeTask(t)
    expect((await summary(t.viewer, t)).tasks.total).toBe(1)
    const stranger = await kit.actor('la')
    expect((await get(stranger, `/api/workspaces/${t.workspaceId}/summary?today=${TODAY}`)).status).toBe(404)
    expect((await request(kit.app).get(`/api/workspaces/${t.workspaceId}/summary?today=${TODAY}`)).status).toBe(401)
  })

  it.each([
    ['thiếu today', ''],
    ['today sai định dạng', '?today=15-06-2030'],
    ['today không có thật', '?today=2030-02-31'],
    ['query lạ', `?today=${TODAY}&x=1`],
    ['today rỗng', '?today='],
  ])('từ chối %s (400)', async (_label, qs) => {
    const t = await team()
    expect((await get(t.owner, `/api/workspaces/${t.workspaceId}/summary${qs}`)).status).toBe(400)
  })

  it('nhóm đã lưu trữ vẫn xem được tổng quan (chỉ đọc)', async () => {
    const t = await team()
    await makeTask(t)
    await send('post', t.owner, `/api/workspaces/${t.workspaceId}/archive`)
    expect((await summary(t.owner, t)).tasks.total).toBe(1)
  })
})
