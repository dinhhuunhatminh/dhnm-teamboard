import { existsSync } from 'node:fs'
import request from 'supertest'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { createApp } from '../../src/app.js'
import { createDb } from '../../src/db/client.js'
import { createPool } from '../../src/db/pool.js'
import { createSession, createUser } from '../../src/modules/auth/auth.repository.js'
import { generateCsrfToken, generateSessionToken } from '../../src/security/tokens.js'

if (existsSync('.env')) {
  process.loadEnvFile('.env')
}

const testDatabaseUrl = process.env.TEST_DATABASE_URL

const SUFFIX = '@tasks-test.example'
const ORIGIN = 'https://app.example.com'
const COOKIE = 'teamboard_session_dev'
const writeHeaders = { Origin: ORIGIN, 'X-TeamBoard-Client': 'web', 'Content-Type': 'application/json' }
const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000'

type Actor = { id: string; email: string; token: string; csrf: string }
type Label = 'admin' | 'member' | 'member2' | 'viewer'
const ROLE_OF: Record<Label, string> = { admin: 'admin', member: 'member', member2: 'member', viewer: 'viewer' }

describe.skipIf(!testDatabaseUrl)('task trên PostgreSQL thật', () => {
  const pool = createPool(testDatabaseUrl ?? 'postgres://invalid')
  const db = createDb(pool)
  const app = createApp({
    pool,
    auth: { db, sessionCookie: { name: COOKIE, secure: false } },
    trustedFrontendOrigins: [ORIGIN],
    rateLimit: { generalPerMinute: 100_000, authPerMinute: 100_000 },
  })

  async function actor(label: string): Promise<Actor> {
    const email = `${label}${SUFFIX}`
    const user = await createUser(db, { email, passwordHash: 'scrypt$demo$khong-phai-hash-that' })
    const { token, tokenHash } = generateSessionToken()
    const csrf = generateCsrfToken()
    await createSession(db, { userId: user.id, tokenHash, csrfToken: csrf })
    return { id: user.id, email, token, csrf }
  }

  const get = (who: Actor, path: string) => request(app).get(path).set('Cookie', `${COOKIE}=${who.token}`)
  const send = (method: 'post' | 'patch' | 'delete', who: Actor, path: string, body: unknown = {}) =>
    request(app)[method](path)
      .set({ ...writeHeaders, Cookie: `${COOKIE}=${who.token}`, 'X-CSRF-Token': who.csrf })
      .send(body as object)

  type Team = {
    workspaceId: string
    projectId: string
    owner: Actor
    admin: Actor
    member: Actor
    member2: Actor
    viewer: Actor
  }

  // Dựng nhóm qua API (người tạo là owner), thêm thành viên bằng SQL, tạo sẵn một project.
  async function team(labels: Label[] = []): Promise<Team> {
    const owner = await actor('chu')
    const created = await send('post', owner, '/api/workspaces', { name: 'Nhóm thử' })
    expect(created.status).toBe(201)
    const workspaceId = created.body.data.id as string
    const people: Record<string, Actor> = {}
    for (const label of labels) {
      const person = await actor(label)
      await pool.query('INSERT INTO memberships(workspace_id, user_id, role) VALUES ($1, $2, $3)', [
        workspaceId,
        person.id,
        ROLE_OF[label],
      ])
      people[label] = person
    }
    const project = await send('post', owner, `/api/workspaces/${workspaceId}/projects`, { name: 'Dự án A' })
    expect(project.status).toBe(201)
    return { workspaceId, projectId: project.body.data.id as string, owner, ...people } as Team
  }

  const tasksUrl = (t: { workspaceId: string; projectId: string }) => `/api/workspaces/${t.workspaceId}/projects/${t.projectId}/tasks`
  const taskUrl = (t: { workspaceId: string }, id: string) => `/api/workspaces/${t.workspaceId}/tasks/${id}`
  const makeTask = async (t: Team, body: Record<string, unknown> = {}, by: Actor = t.owner) => {
    const res = await send('post', by, tasksUrl(t), { title: 'Việc A', ...body })
    expect(res.status).toBe(201)
    return res.body.data as { id: string; version: number; assignee: { id: string } | null }
  }
  const row = async (id: string) =>
    (await pool.query('SELECT assignee_user_id, version, title, status, due_date::text AS due_date, archived_at FROM tasks WHERE id = $1', [id])).rows[0]
  // Chỉ đếm task của chính bộ test này: các tệp test khác chạy song song trên cùng database.
  const ownTaskCount = async () =>
    (
      await pool.query(
        `SELECT count(DISTINCT k.id)::int AS n FROM tasks k JOIN memberships m ON m.workspace_id = k.workspace_id
           JOIN users u ON u.id = m.user_id WHERE u.email LIKE $1`,
        [`%${SUFFIX}`],
      )
    ).rows[0].n as number
  const archiveWorkspace = (t: Team) => send('post', t.owner, `/api/workspaces/${t.workspaceId}/archive`)
  const archiveProject = (t: Team, version = 1) =>
    send('post', t.owner, `/api/workspaces/${t.workspaceId}/projects/${t.projectId}/archive`, { version })

  beforeAll(async () => {
    const { rows } = await pool.query<{ db: string }>('SELECT current_database() AS db')
    expect(rows[0]!.db).toMatch(/^teamboard_.*_test$/)
  })

  afterEach(async () => {
    const { rows } = await pool.query<{ workspace_id: string }>(
      `SELECT DISTINCT m.workspace_id FROM memberships m JOIN users u ON u.id = m.user_id WHERE u.email LIKE $1`,
      [`%${SUFFIX}`],
    )
    const ids = rows.map(r => r.workspace_id)
    if (ids.length > 0) {
      await pool.query('DELETE FROM tasks WHERE workspace_id = ANY($1)', [ids])
      await pool.query('DELETE FROM projects WHERE workspace_id = ANY($1)', [ids])
      await pool.query('DELETE FROM memberships WHERE workspace_id = ANY($1)', [ids])
      await pool.query('DELETE FROM workspaces WHERE id = ANY($1)', [ids])
    }
    await pool.query('DELETE FROM users WHERE email LIKE $1', [`%${SUFFIX}`])
  })

  afterAll(async () => {
    await pool.end()
  })

  describe('tạo task', () => {
    it('owner tạo được: 201, mặc định todo/chưa giao/chưa hạn/version 1, kèm tên project và người tạo', async () => {
      const t = await team()
      const res = await send('post', t.owner, tasksUrl(t), { title: '  Việc đầu tiên  ' })
      expect(res.status).toBe(201)
      expect(res.body.data).toMatchObject({
        workspaceId: t.workspaceId,
        projectId: t.projectId,
        projectName: 'Dự án A',
        title: 'Việc đầu tiên',
        description: '',
        status: 'todo',
        assignee: null,
        dueDate: null,
        version: 1,
        archivedAt: null,
        effectiveArchived: false,
        createdBy: { id: t.owner.id, email: t.owner.email },
      })
      expect(Object.keys(res.body.data.createdBy).sort()).toEqual(['email', 'id'])
    })

    it('admin và member tạo được; viewer bị 403 và không có dòng nào được tạo', async () => {
      const t = await team(['admin', 'member', 'viewer'])
      expect((await send('post', t.admin, tasksUrl(t), { title: 'Của admin' })).status).toBe(201)
      expect((await send('post', t.member, tasksUrl(t), { title: 'Của member' })).status).toBe(201)
      const res = await send('post', t.viewer, tasksUrl(t), { title: 'Không được' })
      expect(res.status).toBe(403)
      expect(res.body.error.code).toBe('FORBIDDEN')
      expect((await pool.query('SELECT count(*)::int AS n FROM tasks WHERE workspace_id = $1', [t.workspaceId])).rows[0].n).toBe(2)
    })

    it('người ngoài nhóm và nhóm không tồn tại nhận cùng một 404', async () => {
      const t = await team()
      const stranger = await actor('la')
      const outsider = await send('post', stranger, tasksUrl(t), { title: 'X' })
      const missing = await send('post', t.owner, `/api/workspaces/${UNKNOWN_ID}/projects/${t.projectId}/tasks`, { title: 'X' })
      expect(outsider.status).toBe(404)
      expect(missing.status).toBe(404)
      expect(outsider.body.error.message).toBe(missing.body.error.message)
    })

    it('project không tồn tại hoặc thuộc nhóm khác: 404 và không tạo task', async () => {
      const a = await team()
      const other = await actor('khac')
      const otherWs = (await send('post', other, '/api/workspaces', { name: 'Nhóm khác' })).body.data.id as string
      const otherProject = (await send('post', other, `/api/workspaces/${otherWs}/projects`, { name: 'Của nhóm khác' })).body.data.id
      const unknown = await send('post', a.owner, `/api/workspaces/${a.workspaceId}/projects/${UNKNOWN_ID}/tasks`, { title: 'X' })
      const crossed = await send('post', a.owner, `/api/workspaces/${a.workspaceId}/projects/${otherProject}/tasks`, { title: 'X' })
      expect(unknown.status).toBe(404)
      expect(crossed.status).toBe(404)
      expect(crossed.body.error.message).toBe(unknown.body.error.message)
      expect(await ownTaskCount()).toBe(0)
      await pool.query('DELETE FROM projects WHERE workspace_id = $1', [otherWs])
      await pool.query('DELETE FROM memberships WHERE workspace_id = $1', [otherWs])
      await pool.query('DELETE FROM workspaces WHERE id = $1', [otherWs])
    })

    it('nhóm đã lưu trữ chặn tạo: 409 WORKSPACE_ARCHIVED; project đã lưu trữ chặn tạo: 409 PROJECT_ARCHIVED', async () => {
      const t = await team()
      await archiveProject(t)
      const blockedByProject = await send('post', t.owner, tasksUrl(t), { title: 'X' })
      expect(blockedByProject.status).toBe(409)
      expect(blockedByProject.body.error.code).toBe('PROJECT_ARCHIVED')
      await archiveWorkspace(t)
      const blockedByWorkspace = await send('post', t.owner, tasksUrl(t), { title: 'X' })
      expect(blockedByWorkspace.body.error.code).toBe('WORKSPACE_ARCHIVED')
      expect(await ownTaskCount()).toBe(0)
    })

    it.each([
      ['tiêu đề rỗng', { title: '   ' }],
      ['thiếu tiêu đề', {}],
      ['tiêu đề 121 ký tự', { title: 'a'.repeat(121) }],
      ['mô tả 5001 ký tự', { title: 'A', description: 'a'.repeat(5001) }],
      ['mô tả null', { title: 'A', description: null }],
      ['status lạ', { title: 'A', status: 'blocked' }],
      ['status all', { title: 'A', status: 'all' }],
      ['assignee không phải UUID', { title: 'A', assigneeUserId: 'abc' }],
      ['hạn 30/02', { title: 'A', dueDate: '2026-02-30' }],
      ['hạn sai định dạng', { title: 'A', dueDate: '2026-2-3' }],
      ['hạn có giờ', { title: 'A', dueDate: '2026-12-01T00:00:00Z' }],
      ['hạn năm 0000', { title: 'A', dueDate: '0000-01-01' }],
      ['hạn năm 5 chữ số', { title: 'A', dueDate: '10000-01-01' }],
      ['hạn 29/02 năm không nhuận', { title: 'A', dueDate: '2027-02-29' }],
      ['hạn là số', { title: 'A', dueDate: 20261201 }],
      ['field lạ workspaceId', { title: 'A', workspaceId: UNKNOWN_ID }],
      ['field lạ projectId', { title: 'A', projectId: UNKNOWN_ID }],
      ['field lạ createdBy', { title: 'A', createdBy: UNKNOWN_ID }],
      ['field lạ version', { title: 'A', version: 9 }],
      ['field lạ archivedAt', { title: 'A', archivedAt: null }],
    ])('dữ liệu sai (%s): 400 và không tạo dòng nào', async (_label, body) => {
      const t = await team()
      const res = await send('post', t.owner, tasksUrl(t), body)
      expect(res.status).toBe(400)
      expect(res.body.error.code).toBe('VALIDATION_ERROR')
      expect(await ownTaskCount()).toBe(0)
    })

    it('biên: tiêu đề 120 emoji, mô tả 5000 ký tự, hạn 29/02 năm nhuận và 31/12 đều hợp lệ; hạn giữ đúng chuỗi', async () => {
      const t = await team()
      const long = await send('post', t.owner, tasksUrl(t), { title: '😀'.repeat(120), description: 'm'.repeat(5000) })
      expect(long.status).toBe(201)
      const leap = await send('post', t.owner, tasksUrl(t), { title: 'Nhuận', dueDate: '2028-02-29' })
      expect(leap.body.data.dueDate).toBe('2028-02-29')
      const edge = await send('post', t.owner, tasksUrl(t), { title: 'Cuối năm', dueDate: '2026-12-31' })
      expect(edge.body.data.dueDate).toBe('2026-12-31')
      const detail = await get(t.owner, taskUrl(t, edge.body.data.id))
      expect(detail.body.data.dueDate).toBe('2026-12-31')
    })

    it('giao cho member/admin/owner được; kết quả hiện email người được giao', async () => {
      const t = await team(['admin', 'member'])
      for (const who of [t.member, t.admin, t.owner]) {
        const res = await send('post', t.owner, tasksUrl(t), { title: 'Có người làm', assigneeUserId: who.id })
        expect(res.status).toBe(201)
        expect(res.body.data.assignee).toEqual({ id: who.id, email: who.email })
      }
    })

    it('giao cho viewer, người ngoài nhóm hoặc id không tồn tại: cùng 400 ASSIGNEE_INVALID, cùng thông báo, không tạo task', async () => {
      const t = await team(['viewer'])
      const stranger = await actor('nguoi-ngoai')
      const results = []
      for (const id of [t.viewer.id, stranger.id, UNKNOWN_ID]) {
        results.push(await send('post', t.owner, tasksUrl(t), { title: 'X', assigneeUserId: id }))
      }
      for (const res of results) {
        expect(res.status).toBe(400)
        expect(res.body.error.code).toBe('ASSIGNEE_INVALID')
      }
      expect(new Set(results.map(res => res.body.error.message)).size).toBe(1)
      expect(await ownTaskCount()).toBe(0)
    })

    it('thiếu CSRF token: 403; chưa đăng nhập: 401', async () => {
      const t = await team()
      const noCsrf = await request(app)
        .post(tasksUrl(t))
        .set({ ...writeHeaders, Cookie: `${COOKIE}=${t.owner.token}` })
        .send({ title: 'X' })
      expect(noCsrf.status).toBe(403)
      expect(noCsrf.body.error.code).toBe('CSRF_INVALID')
      expect((await request(app).get(tasksUrl(t))).status).toBe(401)
    })
  })

  describe('ràng buộc ở database (chốt chặn cuối)', () => {
    it('FK ghép (project_id, workspace_id): task khai nhóm A nhưng project thuộc nhóm B bị từ chối', async () => {
      const a = await team()
      const other = await actor('khac')
      const otherWs = (await send('post', other, '/api/workspaces', { name: 'Nhóm khác' })).body.data.id as string
      await expect(
        pool.query(
          'INSERT INTO tasks(id, workspace_id, project_id, title, created_by) VALUES (gen_random_uuid(), $1, $2, $3, $4)',
          [otherWs, a.projectId, 'X', a.owner.id],
        ),
      ).rejects.toThrow()
      await pool.query('DELETE FROM memberships WHERE workspace_id = $1', [otherWs])
      await pool.query('DELETE FROM workspaces WHERE id = $1', [otherWs])
    })

    it('FK ghép assignee: người không thuộc nhóm không thể là assignee, dù đi thẳng vào SQL', async () => {
      const t = await team()
      const stranger = await actor('nguoi-ngoai')
      await expect(
        pool.query(
          'INSERT INTO tasks(id, workspace_id, project_id, title, created_by, assignee_user_id) VALUES (gen_random_uuid(), $1, $2, $3, $4, $5)',
          [t.workspaceId, t.projectId, 'X', t.owner.id, stranger.id],
        ),
      ).rejects.toThrow()
    })

    it('RESTRICT: xóa thẳng membership khi task còn được giao bị chặn (buộc code phải bỏ assignee trước)', async () => {
      const t = await team(['member'])
      await makeTask(t, { assigneeUserId: t.member.id })
      await expect(
        pool.query('DELETE FROM memberships WHERE workspace_id = $1 AND user_id = $2', [t.workspaceId, t.member.id]),
      ).rejects.toThrow()
    })

    it('CHECK chặn dữ liệu sai dù đi thẳng vào SQL (tiêu đề rỗng/thừa khoảng trắng, status lạ, version 0)', async () => {
      const t = await team()
      const insert = (title: string, status = 'todo', version = 1) =>
        pool.query(
          'INSERT INTO tasks(id, workspace_id, project_id, title, status, version, created_by) VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6)',
          [t.workspaceId, t.projectId, title, status, version, t.owner.id],
        )
      await expect(insert('')).rejects.toThrow()
      await expect(insert(' thừa ')).rejects.toThrow()
      await expect(insert('ok', 'blocked')).rejects.toThrow()
      await expect(insert('ok', 'todo', 0)).rejects.toThrow()
    })

    it('RESTRICT: không xóa vật lý được project còn task', async () => {
      const t = await team()
      await makeTask(t)
      await expect(pool.query('DELETE FROM projects WHERE id = $1', [t.projectId])).rejects.toThrow()
    })
  })

  describe('danh sách, bộ lọc, sắp xếp', () => {
    it('mọi vai trò thành viên đều đọc được; theo project và theo cả nhóm; mới nhất trước; có meta', async () => {
      const t = await team(['admin', 'member', 'viewer'])
      const a = await makeTask(t, { title: 'Một' })
      const b = await makeTask(t, { title: 'Hai' })
      const secondProject = (await send('post', t.owner, `/api/workspaces/${t.workspaceId}/projects`, { name: 'Dự án B' })).body.data.id
      const c = (await send('post', t.owner, `/api/workspaces/${t.workspaceId}/projects/${secondProject}/tasks`, { title: 'Ba' })).body.data

      for (const who of [t.owner, t.admin, t.member, t.viewer]) {
        const inProject = await get(who, tasksUrl(t))
        expect(inProject.status).toBe(200)
        expect(inProject.body.data.map((x: { id: string }) => x.id)).toEqual([b.id, a.id])
        expect(inProject.body.meta).toEqual({ page: 1, limit: 20, total: 2, totalPages: 1 })
        const all = await get(who, `/api/workspaces/${t.workspaceId}/tasks`)
        expect(all.body.data.map((x: { id: string }) => x.id)).toEqual([c.id, b.id, a.id])
        expect(all.body.data[0].projectName).toBe('Dự án B')
      }
    })

    it('người ngoài nhóm 404; project của nhóm khác 404 giống id không tồn tại; danh sách không lẫn task nhóm khác', async () => {
      const a = await team()
      await makeTask(a, { title: 'Của A' })
      const other = await actor('khac')
      const otherWs = (await send('post', other, '/api/workspaces', { name: 'Nhóm khác' })).body.data.id as string
      const otherProject = (await send('post', other, `/api/workspaces/${otherWs}/projects`, { name: 'P' })).body.data.id
      await send('post', other, `/api/workspaces/${otherWs}/projects/${otherProject}/tasks`, { title: 'Của nhóm khác' })

      expect((await get(other, tasksUrl(a))).status).toBe(404)
      const crossed = await get(a.owner, `/api/workspaces/${a.workspaceId}/projects/${otherProject}/tasks`)
      const unknown = await get(a.owner, `/api/workspaces/${a.workspaceId}/projects/${UNKNOWN_ID}/tasks`)
      expect(crossed.status).toBe(404)
      expect(crossed.body.error.message).toBe(unknown.body.error.message)
      const mine = await get(a.owner, `/api/workspaces/${a.workspaceId}/tasks`)
      expect(mine.body.data.map((x: { title: string }) => x.title)).toEqual(['Của A'])
      await pool.query('DELETE FROM tasks WHERE workspace_id = $1', [otherWs])
      await pool.query('DELETE FROM projects WHERE workspace_id = $1', [otherWs])
      await pool.query('DELETE FROM memberships WHERE workspace_id = $1', [otherWs])
      await pool.query('DELETE FROM workspaces WHERE id = $1', [otherWs])
    })

    it('phân trang: page/limit, trang vượt dữ liệu trả 200 rỗng', async () => {
      const t = await team()
      for (const title of ['T1', 'T2', 'T3']) await makeTask(t, { title })
      const p1 = await get(t.owner, `${tasksUrl(t)}?limit=2&page=1`)
      const p2 = await get(t.owner, `${tasksUrl(t)}?limit=2&page=2`)
      const p9 = await get(t.owner, `${tasksUrl(t)}?limit=2&page=9`)
      expect(p1.body.data.map((x: { title: string }) => x.title)).toEqual(['T3', 'T2'])
      expect(p2.body.data.map((x: { title: string }) => x.title)).toEqual(['T1'])
      expect(p1.body.meta).toEqual({ page: 1, limit: 2, total: 3, totalPages: 2 })
      expect(p9.status).toBe(200)
      expect(p9.body.data).toEqual([])
    })

    it('tìm theo tiêu đề không phân biệt hoa thường; % là ký tự thường', async () => {
      const t = await team()
      await makeTask(t, { title: 'Viết Báo cáo' })
      await makeTask(t, { title: 'Giảm 50% chi phí' })
      await makeTask(t, { title: 'Giảm 505 chi phí' })
      const titles = async (q: string) =>
        (await get(t.owner, `${tasksUrl(t)}?q=${encodeURIComponent(q)}`)).body.data.map((x: { title: string }) => x.title)
      expect(await titles('BÁO CÁO')).toEqual(['Viết Báo cáo'])
      expect(await titles('50%')).toEqual(['Giảm 50% chi phí'])
    })

    it('lọc theo status; lọc theo assignee: UUID, me, unassigned; UUID ngoài nhóm cho kết quả rỗng', async () => {
      const t = await team(['member', 'member2'])
      const mine = await makeTask(t, { title: 'Của member', assigneeUserId: t.member.id, status: 'in_progress' })
      const other = await makeTask(t, { title: 'Của member2', assigneeUserId: t.member2.id })
      const free = await makeTask(t, { title: 'Chưa giao', status: 'done' })
      const ids = async (as: Actor, qs: string) =>
        (await get(as, `${tasksUrl(t)}?${qs}`)).body.data.map((x: { id: string }) => x.id).sort()

      expect(await ids(t.owner, 'status=done')).toEqual([free.id])
      expect(await ids(t.owner, 'status=in_progress')).toEqual([mine.id])
      expect(await ids(t.owner, `assignee=${t.member2.id}`)).toEqual([other.id])
      expect(await ids(t.member, 'assignee=me')).toEqual([mine.id])
      expect(await ids(t.member2, 'assignee=me')).toEqual([other.id])
      expect(await ids(t.owner, 'assignee=unassigned')).toEqual([free.id])
      expect(await ids(t.owner, `assignee=${UNKNOWN_ID}`)).toEqual([])
      expect(await ids(t.owner, `status=todo&assignee=unassigned`)).toEqual([])
    })

    it('"việc của tôi" ở cấp nhóm gom task của nhiều project và loại project đã lưu trữ', async () => {
      const t = await team(['member'])
      const second = (await send('post', t.owner, `/api/workspaces/${t.workspaceId}/projects`, { name: 'Dự án B' })).body.data
      const a = await makeTask(t, { title: 'Ở A', assigneeUserId: t.member.id })
      const b = (
        await send('post', t.owner, `/api/workspaces/${t.workspaceId}/projects/${second.id}/tasks`, {
          title: 'Ở B',
          assigneeUserId: t.member.id,
        })
      ).body.data
      const url = `/api/workspaces/${t.workspaceId}/tasks?assignee=me`
      expect((await get(t.member, url)).body.data.map((x: { id: string }) => x.id).sort()).toEqual([a.id, b.id].sort())
      await send('post', t.owner, `/api/workspaces/${t.workspaceId}/projects/${second.id}/archive`, { version: 1 })
      expect((await get(t.member, url)).body.data.map((x: { id: string }) => x.id)).toEqual([a.id])
    })

    it('archive theo hiệu lực: task riêng, project cha, nhóm cha đều tính; mặc định chỉ active', async () => {
      const t = await team()
      const keep = await makeTask(t, { title: 'Còn dùng' })
      const own = await makeTask(t, { title: 'Cất riêng' })
      await send('post', t.owner, `${taskUrl(t, own.id)}/archive`, { version: 1 })
      const names = async (qs = '') =>
        (await get(t.owner, `/api/workspaces/${t.workspaceId}/tasks${qs}`)).body.data
          .map((x: { title: string }) => x.title)
          .sort()
      expect(await names()).toEqual(['Còn dùng'])
      expect(await names('?archive=archived')).toEqual(['Cất riêng'])
      expect(await names('?archive=all')).toEqual(['Còn dùng', 'Cất riêng'])

      await archiveProject(t)
      expect(await names()).toEqual([])
      expect(await names('?archive=archived')).toEqual(['Còn dùng', 'Cất riêng'])
      const detail = await get(t.owner, taskUrl(t, keep.id))
      expect(detail.body.data).toMatchObject({ archivedAt: null, effectiveArchived: true })

      await send('post', t.owner, `/api/workspaces/${t.workspaceId}/projects/${t.projectId}/restore`, { version: 2 })
      expect(await names()).toEqual(['Còn dùng'])
      await archiveWorkspace(t)
      expect(await names()).toEqual([])
      expect(await names('?archive=all')).toEqual(['Còn dùng', 'Cất riêng'])
    })

    it('sắp xếp theo tiêu đề (không phân biệt hoa thường) tăng và giảm dần', async () => {
      const t = await team()
      for (const title of ['banana', 'Apple', 'cherry']) await makeTask(t, { title })
      const titles = async (qs: string) => (await get(t.owner, `${tasksUrl(t)}?${qs}`)).body.data.map((x: { title: string }) => x.title)
      expect(await titles('sort=title&order=asc')).toEqual(['Apple', 'banana', 'cherry'])
      expect(await titles('sort=title&order=desc')).toEqual(['cherry', 'banana', 'Apple'])
    })

    it('sắp xếp theo hạn: chưa đặt hạn luôn xếp CUỐI, cả tăng lẫn giảm dần', async () => {
      const t = await team()
      await makeTask(t, { title: 'Không hạn' })
      await makeTask(t, { title: 'Hạn sớm', dueDate: '2026-01-01' })
      await makeTask(t, { title: 'Hạn muộn', dueDate: '2026-12-31' })
      const titles = async (qs: string) => (await get(t.owner, `${tasksUrl(t)}?${qs}`)).body.data.map((x: { title: string }) => x.title)
      expect(await titles('sort=dueDate&order=asc')).toEqual(['Hạn sớm', 'Hạn muộn', 'Không hạn'])
      expect(await titles('sort=dueDate&order=desc')).toEqual(['Hạn muộn', 'Hạn sớm', 'Không hạn'])
    })

    it('sắp xếp theo updatedAt: task vừa sửa lên đầu khi giảm dần', async () => {
      const t = await team()
      const first = await makeTask(t, { title: 'Cũ' })
      await makeTask(t, { title: 'Mới' })
      await send('patch', t.owner, taskUrl(t, first.id), { version: 1, status: 'done' })
      const titles = (await get(t.owner, `${tasksUrl(t)}?sort=updatedAt&order=desc`)).body.data.map((x: { title: string }) => x.title)
      expect(titles).toEqual(['Cũ', 'Mới'])
    })

    it('hạn bằng nhau: id phá hòa nên phân trang không trùng hay sót dòng', async () => {
      const t = await team()
      for (let i = 0; i < 5; i += 1) await makeTask(t, { title: `Cùng hạn ${i}`, dueDate: '2026-06-01' })
      const seen: string[] = []
      for (const page of [1, 2, 3]) {
        const res = await get(t.owner, `${tasksUrl(t)}?sort=dueDate&order=asc&limit=2&page=${page}`)
        seen.push(...res.body.data.map((x: { id: string }) => x.id))
      }
      expect(seen).toHaveLength(5)
      expect(new Set(seen).size).toBe(5)
    })

    it.each([
      ['sort lạ', 'sort=priority'],
      ['order lạ', 'order=up'],
      ['status all', 'status=all'],
      ['assignee all', 'assignee=all'],
      ['assignee sai định dạng', 'assignee=abc'],
      ['archive lạ', 'archive=xyz'],
      ['page 0', 'page=0'],
      ['limit 101', 'limit=101'],
      ['khóa lạ', 'foo=bar'],
      ['status lặp khóa', 'status=todo&status=done'],
      ['q 101 ký tự', `q=${'a'.repeat(101)}`],
    ])('query sai (%s): 400', async (_label, qs) => {
      const t = await team()
      const res = await get(t.owner, `${tasksUrl(t)}?${qs}`)
      expect(res.status).toBe(400)
      expect(res.body.error.code).toBe('VALIDATION_ERROR')
    })

    it('mã project/task không phải UUID: 400', async () => {
      const t = await team()
      expect((await get(t.owner, `/api/workspaces/${t.workspaceId}/projects/khong-phai-uuid/tasks`)).status).toBe(400)
      expect((await get(t.owner, `/api/workspaces/${t.workspaceId}/tasks/khong-phai-uuid`)).status).toBe(400)
    })
  })

  describe('chi tiết', () => {
    it('mọi thành viên đọc được; người ngoài nhóm và task nhóm khác nhận cùng một 404', async () => {
      const t = await team(['viewer'])
      const task = await makeTask(t)
      expect((await get(t.viewer, taskUrl(t, task.id))).status).toBe(200)
      const stranger = await actor('la')
      const outsider = await get(stranger, taskUrl(t, task.id))
      expect(outsider.status).toBe(404)

      const other = await actor('khac')
      const otherWs = (await send('post', other, '/api/workspaces', { name: 'Nhóm khác' })).body.data.id as string
      const crossed = await get(other, `/api/workspaces/${otherWs}/tasks/${task.id}`)
      const unknown = await get(other, `/api/workspaces/${otherWs}/tasks/${UNKNOWN_ID}`)
      expect(crossed.status).toBe(404)
      expect(crossed.body.error.message).toBe(unknown.body.error.message)
      await pool.query('DELETE FROM memberships WHERE workspace_id = $1', [otherWs])
      await pool.query('DELETE FROM workspaces WHERE id = $1', [otherWs])
    })

    it('đọc được cả khi task, project hoặc nhóm đã lưu trữ', async () => {
      const t = await team()
      const task = await makeTask(t)
      await archiveWorkspace(t)
      const res = await get(t.owner, taskUrl(t, task.id))
      expect(res.status).toBe(200)
      expect(res.body.data.effectiveArchived).toBe(true)
    })
  })

  describe('sửa task và khóa lạc quan', () => {
    it('writer sửa được: version tăng, updatedAt đổi; viewer 403', async () => {
      const t = await team(['member', 'viewer'])
      const task = await makeTask(t)
      const before = (await get(t.owner, taskUrl(t, task.id))).body.data
      const res = await send('patch', t.member, taskUrl(t, task.id), {
        version: 1,
        title: 'Tên mới',
        status: 'in_progress',
        description: 'Mô tả',
        dueDate: '2026-09-09',
      })
      expect(res.status).toBe(200)
      expect(res.body.data).toMatchObject({ title: 'Tên mới', status: 'in_progress', description: 'Mô tả', dueDate: '2026-09-09', version: 2 })
      expect(new Date(res.body.data.updatedAt).getTime()).toBeGreaterThanOrEqual(new Date(before.updatedAt).getTime())

      const denied = await send('patch', t.viewer, taskUrl(t, task.id), { version: 2, title: 'Trộm' })
      expect(denied.status).toBe(403)
      expect((await row(task.id)).title).toBe('Tên mới')
    })

    it('bỏ field thì giữ nguyên; null xóa assignee và hạn; bỏ field assignee KHÔNG xóa assignee', async () => {
      const t = await team(['member'])
      const task = await makeTask(t, { assigneeUserId: t.member.id, dueDate: '2026-05-05', description: 'Giữ' })
      const onlyTitle = await send('patch', t.owner, taskUrl(t, task.id), { version: 1, title: 'Đổi tên' })
      expect(onlyTitle.body.data).toMatchObject({ assignee: { id: t.member.id }, dueDate: '2026-05-05', description: 'Giữ' })
      const cleared = await send('patch', t.owner, taskUrl(t, task.id), { version: 2, assigneeUserId: null, dueDate: null })
      expect(cleared.body.data).toMatchObject({ assignee: null, dueDate: null, title: 'Đổi tên' })
      const emptyDesc = await send('patch', t.owner, taskUrl(t, task.id), { version: 3, description: '' })
      expect(emptyDesc.body.data.description).toBe('')
    })

    it('đổi assignee sang người khác hợp lệ; sang viewer/người ngoài/id lạ: 400 ASSIGNEE_INVALID, dữ liệu không đổi', async () => {
      const t = await team(['member', 'member2', 'viewer'])
      const task = await makeTask(t, { assigneeUserId: t.member.id })
      const ok = await send('patch', t.owner, taskUrl(t, task.id), { version: 1, assigneeUserId: t.member2.id })
      expect(ok.body.data.assignee.id).toBe(t.member2.id)
      const stranger = await actor('nguoi-ngoai')
      for (const id of [t.viewer.id, stranger.id, UNKNOWN_ID]) {
        const res = await send('patch', t.owner, taskUrl(t, task.id), { version: 2, assigneeUserId: id })
        expect(res.status).toBe(400)
        expect(res.body.error.code).toBe('ASSIGNEE_INVALID')
      }
      expect(await row(task.id)).toMatchObject({ assignee_user_id: t.member2.id, version: 2 })
    })

    it('assignee GIỮ NGUYÊN cũng phải còn hợp lệ: nếu họ đã thành viewer (ngoài đường dọn), sửa tiêu đề bị ASSIGNEE_INVALID', async () => {
      const t = await team(['member'])
      const task = await makeTask(t, { assigneeUserId: t.member.id })
      // Cố ý hạ role bằng SQL, bỏ qua luồng dọn assignee, để kiểm chốt chặn thứ hai ở nghiệp vụ.
      await pool.query('UPDATE memberships SET role = $3 WHERE workspace_id = $1 AND user_id = $2', [t.workspaceId, t.member.id, 'viewer'])
      const res = await send('patch', t.owner, taskUrl(t, task.id), { version: 1, title: 'Đổi tên' })
      expect(res.status).toBe(400)
      expect(res.body.error.code).toBe('ASSIGNEE_INVALID')
      // Gỡ giao việc cùng lúc thì hợp lệ.
      const fixed = await send('patch', t.owner, taskUrl(t, task.id), { version: 1, title: 'Đổi tên', assigneeUserId: null })
      expect(fixed.status).toBe(200)
    })

    it('gửi giá trị giống cũ vẫn tăng version', async () => {
      const t = await team()
      const task = await makeTask(t, { title: 'Giữ' })
      const res = await send('patch', t.owner, taskUrl(t, task.id), { version: 1, title: 'Giữ' })
      expect(res.body.data.version).toBe(2)
    })

    it('XUNG ĐỘT: người lưu sau với version cũ nhận 409 VERSION_CONFLICT và dữ liệu người trước không mất', async () => {
      const t = await team(['member'])
      const task = await makeTask(t)
      expect((await send('patch', t.owner, taskUrl(t, task.id), { version: 1, title: 'Bản của An' })).status).toBe(200)
      const binh = await send('patch', t.member, taskUrl(t, task.id), { version: 1, title: 'Bản của Bình' })
      expect(binh.status).toBe(409)
      expect(binh.body.error.code).toBe('VERSION_CONFLICT')
      expect(await row(task.id)).toMatchObject({ title: 'Bản của An', version: 2 })
    })

    it('version lớn hơn hiện tại cũng là xung đột; version cũ ưu tiên hơn lỗi assignee', async () => {
      const t = await team(['viewer'])
      const task = await makeTask(t)
      const ahead = await send('patch', t.owner, taskUrl(t, task.id), { version: 5, title: 'X' })
      expect(ahead.body.error.code).toBe('VERSION_CONFLICT')
      const both = await send('patch', t.owner, taskUrl(t, task.id), { version: 5, assigneeUserId: t.viewer.id })
      expect(both.body.error.code).toBe('VERSION_CONFLICT')
    })

    it('HAI REQUEST ĐỒNG THỜI cùng version: đúng một cái thành công, cái kia 409, version cuối là 2', async () => {
      const t = await team(['member'])
      const task = await makeTask(t)
      const [a, b] = await Promise.all([
        send('patch', t.owner, taskUrl(t, task.id), { version: 1, title: 'Từ owner' }),
        send('patch', t.member, taskUrl(t, task.id), { version: 1, title: 'Từ member' }),
      ])
      expect([a.status, b.status].sort()).toEqual([200, 409])
      expect((await row(task.id)).version).toBe(2)
    })

    it('task đã lưu trữ riêng: 409 TASK_ARCHIVED; project lưu trữ: PROJECT_ARCHIVED; nhóm lưu trữ: WORKSPACE_ARCHIVED', async () => {
      const t = await team()
      const own = await makeTask(t, { title: 'Cất riêng' })
      const other = await makeTask(t, { title: 'Còn lại' })
      await send('post', t.owner, `${taskUrl(t, own.id)}/archive`, { version: 1 })
      const blockedTask = await send('patch', t.owner, taskUrl(t, own.id), { version: 2, title: 'X' })
      expect(blockedTask.body.error.code).toBe('TASK_ARCHIVED')

      await archiveProject(t)
      const blockedProject = await send('patch', t.owner, taskUrl(t, other.id), { version: 1, title: 'X' })
      expect(blockedProject.status).toBe(409)
      expect(blockedProject.body.error.code).toBe('PROJECT_ARCHIVED')

      await archiveWorkspace(t)
      const blockedWorkspace = await send('patch', t.owner, taskUrl(t, other.id), { version: 1, title: 'X' })
      expect(blockedWorkspace.body.error.code).toBe('WORKSPACE_ARCHIVED')
      expect((await row(other.id)).title).toBe('Còn lại')
    })

    it('thứ tự lỗi: người ngoài 404 → viewer 403 (trước cả task không tồn tại) → task lạ 404', async () => {
      const t = await team(['viewer'])
      const stranger = await actor('la')
      expect((await send('patch', stranger, taskUrl(t, UNKNOWN_ID), { version: 1, title: 'X' })).status).toBe(404)
      expect((await send('patch', t.viewer, taskUrl(t, UNKNOWN_ID), { version: 1, title: 'X' })).status).toBe(403)
      expect((await send('patch', t.owner, taskUrl(t, UNKNOWN_ID), { version: 1, title: 'X' })).status).toBe(404)
    })

    it.each([
      ['thiếu version', { title: 'X' }],
      ['chỉ có version', { version: 1 }],
      ['body rỗng', {}],
      ['version là chuỗi', { version: '1', title: 'X' }],
      ['version 0', { version: 0, title: 'X' }],
      ['version thực', { version: 1.5, title: 'X' }],
      ['version vượt int32', { version: 2_147_483_648, title: 'X' }],
      ['tiêu đề rỗng', { version: 1, title: ' ' }],
      ['tiêu đề null', { version: 1, title: null }],
      ['status null', { version: 1, status: null }],
      ['mô tả null', { version: 1, description: null }],
      ['status lạ', { version: 1, status: 'blocked' }],
      ['hạn không có thật', { version: 1, dueDate: '2026-04-31' }],
      ['assignee không phải UUID', { version: 1, assigneeUserId: 'abc' }],
      ['field lạ projectId', { version: 1, title: 'X', projectId: UNKNOWN_ID }],
      ['field lạ workspaceId', { version: 1, title: 'X', workspaceId: UNKNOWN_ID }],
      ['field lạ createdBy', { version: 1, title: 'X', createdBy: UNKNOWN_ID }],
      ['field lạ archivedAt', { version: 1, title: 'X', archivedAt: null }],
    ])('PATCH sai (%s): 400 và dữ liệu không đổi', async (_label, body) => {
      const t = await team()
      const task = await makeTask(t, { title: 'Gốc' })
      const res = await send('patch', t.owner, taskUrl(t, task.id), body)
      expect(res.status).toBe(400)
      expect(res.body.error.code).toBe('VALIDATION_ERROR')
      expect(await row(task.id)).toMatchObject({ title: 'Gốc', version: 1 })
    })

    it('version chạm trần int32: rollback, báo INTERNAL_ERROR, không tràn và không reset', async () => {
      const t = await team()
      const task = await makeTask(t, { title: 'Gốc' })
      await pool.query('UPDATE tasks SET version = 2147483647 WHERE id = $1', [task.id])
      const res = await send('patch', t.owner, taskUrl(t, task.id), { version: 2_147_483_647, title: 'X' })
      expect(res.status).toBe(500)
      expect(await row(task.id)).toMatchObject({ title: 'Gốc', version: 2_147_483_647 })
    })

    it('sửa đồng thời với lưu trữ nhóm: kết quả nào cũng nhất quán (200 rồi lưu trữ, hoặc 409 WORKSPACE_ARCHIVED)', async () => {
      const t = await team()
      const task = await makeTask(t, { title: 'Gốc' })
      const [edit, archive] = await Promise.all([
        send('patch', t.owner, taskUrl(t, task.id), { version: 1, title: 'Đổi tên' }),
        archiveWorkspace(t),
      ])
      expect(archive.status).toBe(200)
      expect([200, 409]).toContain(edit.status)
      expect((await row(task.id)).title).toBe(edit.status === 200 ? 'Đổi tên' : 'Gốc')
      if (edit.status === 409) expect(edit.body.error.code).toBe('WORKSPACE_ARCHIVED')
    })

    it('thiếu CSRF khi sửa: 403, dữ liệu không đổi', async () => {
      const t = await team()
      const task = await makeTask(t)
      const res = await request(app)
        .patch(taskUrl(t, task.id))
        .set({ ...writeHeaders, Cookie: `${COOKIE}=${t.owner.token}` })
        .send({ version: 1, title: 'X' })
      expect(res.status).toBe(403)
      expect((await row(task.id)).version).toBe(1)
    })
  })

  describe('lưu trữ và khôi phục task', () => {
    it('archive: tăng version, đặt archivedAt; archive lần hai ALREADY_ARCHIVED; viewer 403', async () => {
      const t = await team(['member', 'viewer'])
      const task = await makeTask(t)
      const denied = await send('post', t.viewer, `${taskUrl(t, task.id)}/archive`, { version: 1 })
      expect(denied.status).toBe(403)
      const res = await send('post', t.member, `${taskUrl(t, task.id)}/archive`, { version: 1 })
      expect(res.status).toBe(200)
      expect(res.body.data).toMatchObject({ version: 2, effectiveArchived: true })
      expect(res.body.data.archivedAt).not.toBeNull()
      const again = await send('post', t.owner, `${taskUrl(t, task.id)}/archive`, { version: 2 })
      expect(again.body.error.code).toBe('ALREADY_ARCHIVED')
    })

    it('restore: xóa archivedAt, tăng version; restore task chưa lưu trữ NOT_ARCHIVED', async () => {
      const t = await team()
      const task = await makeTask(t)
      const notYet = await send('post', t.owner, `${taskUrl(t, task.id)}/restore`, { version: 1 })
      expect(notYet.body.error.code).toBe('NOT_ARCHIVED')
      await send('post', t.owner, `${taskUrl(t, task.id)}/archive`, { version: 1 })
      const res = await send('post', t.owner, `${taskUrl(t, task.id)}/restore`, { version: 2 })
      expect(res.body.data).toMatchObject({ version: 3, archivedAt: null, effectiveArchived: false })
    })

    it('project hoặc nhóm cha lưu trữ chặn cả archive lẫn restore: phải xử lý cha trước', async () => {
      const t = await team()
      const task = await makeTask(t)
      await send('post', t.owner, `${taskUrl(t, task.id)}/archive`, { version: 1 })
      await archiveProject(t)
      const restore = await send('post', t.owner, `${taskUrl(t, task.id)}/restore`, { version: 2 })
      expect(restore.status).toBe(409)
      expect(restore.body.error.code).toBe('PROJECT_ARCHIVED')
      await archiveWorkspace(t)
      const underWorkspace = await send('post', t.owner, `${taskUrl(t, task.id)}/restore`, { version: 2 })
      expect(underWorkspace.body.error.code).toBe('WORKSPACE_ARCHIVED')
      expect((await row(task.id)).archived_at).not.toBeNull()
    })

    it('archive/restore với version cũ: 409 VERSION_CONFLICT; body sai: 400', async () => {
      const t = await team()
      const task = await makeTask(t)
      await send('patch', t.owner, taskUrl(t, task.id), { version: 1, title: 'Đã đổi' })
      const stale = await send('post', t.owner, `${taskUrl(t, task.id)}/archive`, { version: 1 })
      expect(stale.body.error.code).toBe('VERSION_CONFLICT')
      expect((await send('post', t.owner, `${taskUrl(t, task.id)}/archive`, {})).status).toBe(400)
      expect((await send('post', t.owner, `${taskUrl(t, task.id)}/archive`, { version: 2, title: 'X' })).status).toBe(400)
    })
  })

  // NỢ KỸ THUẬT TỪ MỤC 6: gỡ thành viên / hạ xuống viewer / tự rời nhóm phải bỏ assignee (docs/TRANSACTION.md mục 4).
  describe('bỏ assignee khi thành viên mất quyền', () => {
    async function assigned(t: Team, who: Actor) {
      const open = await makeTask(t, { title: 'Đang làm', assigneeUserId: who.id })
      const toArchive = await makeTask(t, { title: 'Đã cất', assigneeUserId: who.id })
      await send('post', t.owner, `${taskUrl(t, toArchive.id)}/archive`, { version: 1 })
      return { open, archived: toArchive }
    }

    it('gỡ thành viên: bỏ assignee MỌI task của họ (kể cả task lưu trữ), tăng version, rồi xóa membership', async () => {
      const t = await team(['member', 'member2'])
      const mine = await assigned(t, t.member)
      const others = await makeTask(t, { title: 'Của người khác', assigneeUserId: t.member2.id })
      const before = await pool.query('SELECT updated_at FROM tasks WHERE id = $1', [mine.open.id])

      const res = await send('delete', t.owner, `/api/workspaces/${t.workspaceId}/members/${t.member.id}`)
      expect(res.status).toBe(204)

      expect(await row(mine.open.id)).toMatchObject({ assignee_user_id: null, version: 2 })
      expect(await row(mine.archived.id)).toMatchObject({ assignee_user_id: null, version: 3 })
      expect(new Date((await pool.query('SELECT updated_at FROM tasks WHERE id = $1', [mine.open.id])).rows[0].updated_at).getTime()).toBeGreaterThan(
        new Date(before.rows[0].updated_at).getTime(),
      )
      // Task của người khác không bị đụng.
      expect(await row(others.id)).toMatchObject({ assignee_user_id: t.member2.id, version: 1 })
      expect((await pool.query('SELECT 1 FROM memberships WHERE workspace_id = $1 AND user_id = $2', [t.workspaceId, t.member.id])).rowCount).toBe(0)
    })

    it('form cũ của task bị bỏ assignee nhận 409 thay vì giao lại cho người đã mất quyền', async () => {
      const t = await team(['member'])
      const task = await makeTask(t, { assigneeUserId: t.member.id })
      await send('delete', t.owner, `/api/workspaces/${t.workspaceId}/members/${t.member.id}`)
      const stale = await send('patch', t.owner, taskUrl(t, task.id), { version: 1, title: 'Từ form cũ' })
      expect(stale.status).toBe(409)
      expect(stale.body.error.code).toBe('VERSION_CONFLICT')
    })

    it('hạ xuống viewer: bỏ assignee, tăng version, vẫn là thành viên (viewer)', async () => {
      const t = await team(['member'])
      const mine = await assigned(t, t.member)
      const res = await send('patch', t.owner, `/api/workspaces/${t.workspaceId}/members/${t.member.id}/role`, { role: 'viewer' })
      expect(res.status).toBe(200)
      expect(await row(mine.open.id)).toMatchObject({ assignee_user_id: null, version: 2 })
      expect(await row(mine.archived.id)).toMatchObject({ assignee_user_id: null, version: 3 })
      expect((await pool.query('SELECT role FROM memberships WHERE workspace_id = $1 AND user_id = $2', [t.workspaceId, t.member.id])).rows[0].role).toBe('viewer')
    })

    it('nâng lên admin giữ nguyên assignee; viewer lên member KHÔNG tự nhận lại việc cũ', async () => {
      const t = await team(['member'])
      const task = await makeTask(t, { assigneeUserId: t.member.id })
      await send('patch', t.owner, `/api/workspaces/${t.workspaceId}/members/${t.member.id}/role`, { role: 'admin' })
      expect(await row(task.id)).toMatchObject({ assignee_user_id: t.member.id, version: 1 })

      await send('patch', t.owner, `/api/workspaces/${t.workspaceId}/members/${t.member.id}/role`, { role: 'viewer' })
      expect((await row(task.id)).assignee_user_id).toBeNull()
      await send('patch', t.owner, `/api/workspaces/${t.workspaceId}/members/${t.member.id}/role`, { role: 'member' })
      expect((await row(task.id)).assignee_user_id).toBeNull()
    })

    it('tự rời nhóm: bỏ assignee task của mình (kể cả khi nhóm đã lưu trữ)', async () => {
      const t = await team(['member'])
      const mine = await assigned(t, t.member)
      await archiveWorkspace(t)
      const res = await send('post', t.member, `/api/workspaces/${t.workspaceId}/leave`)
      expect(res.status).toBe(204)
      expect(await row(mine.open.id)).toMatchObject({ assignee_user_id: null, version: 2 })
      expect(await row(mine.archived.id)).toMatchObject({ assignee_user_id: null, version: 3 })
    })

    it('thao tác bị từ chối (admin gỡ admin khác, member gỡ người) thì KHÔNG đụng tới assignee', async () => {
      const t = await team(['admin', 'member', 'member2'])
      const task = await makeTask(t, { assigneeUserId: t.admin.id })
      const forbidden = await send('delete', t.member, `/api/workspaces/${t.workspaceId}/members/${t.admin.id}`)
      expect(forbidden.status).toBe(403)
      expect(await row(task.id)).toMatchObject({ assignee_user_id: t.admin.id, version: 1 })
    })

    it('chỉ bỏ assignee TRONG nhóm đó: cùng một người ở nhóm khác vẫn giữ việc', async () => {
      const t = await team(['member'])
      const taskHere = await makeTask(t, { assigneeUserId: t.member.id })
      // Cùng người dùng nhưng là member của một nhóm thứ hai, có task riêng ở đó.
      const otherOwner = await actor('chu-khac')
      const otherWs = (await send('post', otherOwner, '/api/workspaces', { name: 'Nhóm thứ hai' })).body.data.id as string
      await pool.query('INSERT INTO memberships(workspace_id, user_id, role) VALUES ($1, $2, $3)', [otherWs, t.member.id, 'member'])
      const otherProject = (await send('post', otherOwner, `/api/workspaces/${otherWs}/projects`, { name: 'P' })).body.data.id
      const taskThere = (
        await send('post', otherOwner, `/api/workspaces/${otherWs}/projects/${otherProject}/tasks`, { title: 'Ở nhóm kia', assigneeUserId: t.member.id })
      ).body.data

      await send('delete', t.owner, `/api/workspaces/${t.workspaceId}/members/${t.member.id}`)
      expect((await row(taskHere.id)).assignee_user_id).toBeNull()
      expect(await row(taskThere.id)).toMatchObject({ assignee_user_id: t.member.id, version: 1 })
      await pool.query('DELETE FROM tasks WHERE workspace_id = $1', [otherWs])
      await pool.query('DELETE FROM projects WHERE workspace_id = $1', [otherWs])
      await pool.query('DELETE FROM memberships WHERE workspace_id = $1', [otherWs])
      await pool.query('DELETE FROM workspaces WHERE id = $1', [otherWs])
    })

    it('ĐUA: giao việc cho X đồng thời với gỡ X: không bao giờ còn task giao cho người đã mất quyền, không có lỗi 500', async () => {
      for (let round = 0; round < 4; round += 1) {
        const t = await team(['member'])
        const task = await makeTask(t, { title: `Vòng ${round}` })
        const [assign, remove] = await Promise.all([
          send('patch', t.owner, taskUrl(t, task.id), { version: 1, assigneeUserId: t.member.id }),
          send('delete', t.owner, `/api/workspaces/${t.workspaceId}/members/${t.member.id}`),
        ])
        expect(remove.status).toBe(204)
        // Hoặc giao trước rồi bị bỏ (200), hoặc giao sau khi họ đã bị gỡ (400): cả hai hợp lệ, 500 thì không.
        expect([200, 400]).toContain(assign.status)
        const state = await row(task.id)
        expect(state.assignee_user_id).toBeNull()
        const stale = await pool.query(
          `SELECT count(*)::int AS n FROM tasks k
             LEFT JOIN memberships m ON m.workspace_id = k.workspace_id AND m.user_id = k.assignee_user_id
            WHERE k.workspace_id = $1 AND k.assignee_user_id IS NOT NULL AND (m.user_id IS NULL OR m.role = 'viewer')`,
          [t.workspaceId],
        )
        expect(stale.rows[0].n).toBe(0)
        await afterEachCleanup()
      }
    })

    it('ĐUA: tạo task giao cho X đồng thời với hạ X xuống viewer: kết quả luôn nhất quán', async () => {
      for (let round = 0; round < 4; round += 1) {
        const t = await team(['member'])
        const [create, demote] = await Promise.all([
          send('post', t.owner, tasksUrl(t), { title: `Vòng ${round}`, assigneeUserId: t.member.id }),
          send('patch', t.owner, `/api/workspaces/${t.workspaceId}/members/${t.member.id}/role`, { role: 'viewer' }),
        ])
        expect(demote.status).toBe(200)
        expect([201, 400]).toContain(create.status)
        const stale = await pool.query(
          `SELECT count(*)::int AS n FROM tasks k JOIN memberships m ON m.workspace_id = k.workspace_id AND m.user_id = k.assignee_user_id
            WHERE k.workspace_id = $1 AND m.role = 'viewer'`,
          [t.workspaceId],
        )
        expect(stale.rows[0].n).toBe(0)
        await afterEachCleanup()
      }
    })
  })

  async function afterEachCleanup() {
    const { rows } = await pool.query<{ workspace_id: string }>(
      `SELECT DISTINCT m.workspace_id FROM memberships m JOIN users u ON u.id = m.user_id WHERE u.email LIKE $1`,
      [`%${SUFFIX}`],
    )
    const ids = rows.map(r => r.workspace_id)
    if (ids.length > 0) {
      await pool.query('DELETE FROM tasks WHERE workspace_id = ANY($1)', [ids])
      await pool.query('DELETE FROM projects WHERE workspace_id = ANY($1)', [ids])
      await pool.query('DELETE FROM memberships WHERE workspace_id = ANY($1)', [ids])
      await pool.query('DELETE FROM workspaces WHERE id = ANY($1)', [ids])
    }
    await pool.query('DELETE FROM users WHERE email LIKE $1', [`%${SUFFIX}`])
  }
})
