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

const SUFFIX = '@projects-test.example'
const ORIGIN = 'https://app.example.com'
const COOKIE = 'teamboard_session_dev'
const writeHeaders = { Origin: ORIGIN, 'X-TeamBoard-Client': 'web', 'Content-Type': 'application/json' }
const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000'

type Actor = { id: string; email: string; token: string; csrf: string }
type Role = 'admin' | 'member' | 'viewer'

describe.skipIf(!testDatabaseUrl)('project trên PostgreSQL thật', () => {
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

  async function team(roles: Partial<Record<'admin' | 'member' | 'viewer', true>> = {}) {
    const owner = await actor('chu')
    const created = await send('post', owner, '/api/workspaces', { name: 'Nhóm thử' })
    expect(created.status).toBe(201)
    const workspaceId = created.body.data.id as string
    const people: Record<string, Actor> = {}
    for (const label of ['admin', 'member', 'viewer'] as const) {
      if (!roles[label]) continue
      const person = await actor(label)
      await pool.query('INSERT INTO memberships(workspace_id, user_id, role) VALUES ($1, $2, $3)', [
        workspaceId,
        person.id,
        label satisfies Role,
      ])
      people[label] = person
    }
    return { workspaceId, owner, ...people } as { workspaceId: string; owner: Actor; admin: Actor; member: Actor; viewer: Actor }
  }

  const base = (workspaceId: string) => `/api/workspaces/${workspaceId}/projects`
  const makeProject = async (t: { workspaceId: string; owner: Actor }, name = 'Dự án A', description?: string) => {
    const res = await send('post', t.owner, base(t.workspaceId), description === undefined ? { name } : { name, description })
    expect(res.status).toBe(201)
    return res.body.data as { id: string; version: number }
  }
  const archiveWorkspace = (t: { workspaceId: string; owner: Actor }) =>
    send('post', t.owner, `/api/workspaces/${t.workspaceId}/archive`)
  const countProjects = async (workspaceId: string) =>
    Number((await pool.query('SELECT count(*) FROM projects WHERE workspace_id = $1', [workspaceId])).rows[0].count)

  beforeAll(async () => {
    const { rows } = await pool.query<{ db: string }>('SELECT current_database() AS db')
    expect(rows[0]!.db).toMatch(/^teamboard_.*_test$/)
  })

  afterEach(async () => {
    const { rows } = await pool.query<{ workspace_id: string }>(
      `SELECT DISTINCT m.workspace_id FROM memberships m JOIN users u ON u.id = m.user_id WHERE u.email LIKE $1`,
      [`%${SUFFIX}`],
    )
    const ids = rows.map(row => row.workspace_id)
    if (ids.length > 0) {
      await pool.query('DELETE FROM projects WHERE workspace_id = ANY($1)', [ids])
      await pool.query('DELETE FROM memberships WHERE workspace_id = ANY($1)', [ids])
      await pool.query('DELETE FROM workspaces WHERE id = ANY($1)', [ids])
    }
    await pool.query('DELETE FROM users WHERE email LIKE $1', [`%${SUFFIX}`])
  })

  afterAll(async () => {
    await pool.end()
  })

  describe('tạo project', () => {
    it('owner tạo được: 201, version 1, mô tả mặc định rỗng, người tạo lấy từ phiên', async () => {
      const t = await team()
      const res = await send('post', t.owner, base(t.workspaceId), { name: '  Dự án A  ' })
      expect(res.status).toBe(201)
      expect(res.body.data).toMatchObject({
        workspaceId: t.workspaceId,
        name: 'Dự án A',
        description: '',
        version: 1,
        archivedAt: null,
        effectiveArchived: false,
        createdBy: { id: t.owner.id, email: t.owner.email },
      })
      expect(Object.keys(res.body.data.createdBy).sort()).toEqual(['email', 'id'])
    })

    it('admin tạo được, member và viewer bị 403 và không có dòng nào được tạo', async () => {
      const t = await team({ admin: true, member: true, viewer: true })
      expect((await send('post', t.admin, base(t.workspaceId), { name: 'Của admin' })).status).toBe(201)
      for (const who of [t.member, t.viewer]) {
        const res = await send('post', who, base(t.workspaceId), { name: 'Không được' })
        expect(res.status).toBe(403)
        expect(res.body.error.code).toBe('FORBIDDEN')
      }
      expect(await countProjects(t.workspaceId)).toBe(1)
    })

    it('người ngoài nhóm và nhóm không tồn tại nhận cùng một 404', async () => {
      const t = await team()
      const stranger = await actor('la')
      const outsider = await send('post', stranger, base(t.workspaceId), { name: 'X' })
      const missing = await send('post', t.owner, base(UNKNOWN_ID), { name: 'X' })
      expect(outsider.status).toBe(404)
      expect(missing.status).toBe(404)
      expect(outsider.body.error.message).toBe(missing.body.error.message)
    })

    it('nhóm đã lưu trữ chặn tạo: 409 WORKSPACE_ARCHIVED', async () => {
      const t = await team()
      await archiveWorkspace(t)
      const res = await send('post', t.owner, base(t.workspaceId), { name: 'X' })
      expect(res.status).toBe(409)
      expect(res.body.error.code).toBe('WORKSPACE_ARCHIVED')
      expect(await countProjects(t.workspaceId)).toBe(0)
    })

    it.each([
      ['tên rỗng', { name: '   ' }],
      ['tên 101 ký tự', { name: 'a'.repeat(101) }],
      ['thiếu tên', {}],
      ['mô tả 2001 ký tự', { name: 'A', description: 'a'.repeat(2001) }],
      ['mô tả null', { name: 'A', description: null }],
      ['field lạ createdBy', { name: 'A', createdBy: UNKNOWN_ID }],
      ['field lạ workspaceId', { name: 'A', workspaceId: UNKNOWN_ID }],
      ['field lạ version', { name: 'A', version: 9 }],
    ])('dữ liệu sai (%s): 400 và không tạo dòng nào', async (_label, body) => {
      const t = await team()
      const res = await send('post', t.owner, base(t.workspaceId), body)
      expect(res.status).toBe(400)
      expect(res.body.error.code).toBe('VALIDATION_ERROR')
      expect(await countProjects(t.workspaceId)).toBe(0)
    })

    it('biên: tên đúng 100 emoji và mô tả đúng 2000 ký tự hợp lệ (đếm theo code point)', async () => {
      const t = await team()
      const res = await send('post', t.owner, base(t.workspaceId), { name: '😀'.repeat(100), description: 'm'.repeat(2000) })
      expect(res.status).toBe(201)
    })

    it('hai project cùng tên được phép', async () => {
      const t = await team()
      await makeProject(t, 'Trùng tên')
      await makeProject(t, 'Trùng tên')
      expect(await countProjects(t.workspaceId)).toBe(2)
    })

    it('thiếu CSRF token thì 403 và không tạo gì', async () => {
      const t = await team()
      const res = await request(app)
        .post(base(t.workspaceId))
        .set({ ...writeHeaders, Cookie: `${COOKIE}=${t.owner.token}` })
        .send({ name: 'X' })
      expect(res.status).toBe(403)
      expect(res.body.error.code).toBe('CSRF_INVALID')
      expect(await countProjects(t.workspaceId)).toBe(0)
    })

    it('chưa đăng nhập: 401', async () => {
      const t = await team()
      const res = await request(app).get(base(t.workspaceId))
      expect(res.status).toBe(401)
    })
  })

  describe('danh sách và chi tiết', () => {
    it('mọi vai trò thành viên đều đọc được; sắp mới nhất trước và có meta', async () => {
      const t = await team({ admin: true, member: true, viewer: true })
      const first = await makeProject(t, 'Một')
      const second = await makeProject(t, 'Hai')
      for (const who of [t.owner, t.admin, t.member, t.viewer]) {
        const res = await get(who, base(t.workspaceId))
        expect(res.status).toBe(200)
        expect(res.body.data.map((p: { id: string }) => p.id)).toEqual([second.id, first.id])
        expect(res.body.meta).toEqual({ page: 1, limit: 20, total: 2, totalPages: 1 })
      }
    })

    it('người ngoài nhóm nhận 404 cho cả danh sách lẫn chi tiết', async () => {
      const t = await team()
      const project = await makeProject(t)
      const stranger = await actor('la')
      expect((await get(stranger, base(t.workspaceId))).status).toBe(404)
      expect((await get(stranger, `${base(t.workspaceId)}/${project.id}`)).status).toBe(404)
    })

    it('project của nhóm khác không xem được qua đường dẫn nhóm mình (cùng 404 với id không tồn tại)', async () => {
      const a = await team()
      const projectOfA = await makeProject(a)
      const other = await actor('khac')
      const otherWs = (await send('post', other, '/api/workspaces', { name: 'Nhóm khác' })).body.data.id as string

      const crossed = await get(other, `${base(otherWs)}/${projectOfA.id}`)
      const unknown = await get(other, `${base(otherWs)}/${UNKNOWN_ID}`)
      expect(crossed.status).toBe(404)
      expect(crossed.body.error.message).toBe(unknown.body.error.message)

      const patched = await send('patch', other, `${base(otherWs)}/${projectOfA.id}`, { version: 1, name: 'Chiếm' })
      expect(patched.status).toBe(404)
      const row = await pool.query('SELECT name FROM projects WHERE id = $1', [projectOfA.id])
      expect(row.rows[0].name).toBe('Dự án A')
      await pool.query('DELETE FROM memberships WHERE workspace_id = $1', [otherWs])
      await pool.query('DELETE FROM workspaces WHERE id = $1', [otherWs])
    })

    it('danh sách chỉ chứa project của đúng nhóm', async () => {
      const a = await team()
      await makeProject(a, 'Của A')
      const other = await actor('khac')
      const otherWs = (await send('post', other, '/api/workspaces', { name: 'Nhóm khác' })).body.data.id as string
      await send('post', other, base(otherWs), { name: 'Của nhóm khác' })
      const res = await get(a.owner, base(a.workspaceId))
      expect(res.body.data.map((p: { name: string }) => p.name)).toEqual(['Của A'])
      await pool.query('DELETE FROM projects WHERE workspace_id = $1', [otherWs])
      await pool.query('DELETE FROM memberships WHERE workspace_id = $1', [otherWs])
      await pool.query('DELETE FROM workspaces WHERE id = $1', [otherWs])
    })

    it('phân trang: page/limit, trang vượt dữ liệu trả 200 rỗng', async () => {
      const t = await team()
      for (const name of ['P1', 'P2', 'P3']) await makeProject(t, name)
      const page1 = await get(t.owner, `${base(t.workspaceId)}?limit=2&page=1`)
      const page2 = await get(t.owner, `${base(t.workspaceId)}?limit=2&page=2`)
      const page9 = await get(t.owner, `${base(t.workspaceId)}?limit=2&page=9`)
      expect(page1.body.data.map((p: { name: string }) => p.name)).toEqual(['P3', 'P2'])
      expect(page2.body.data.map((p: { name: string }) => p.name)).toEqual(['P1'])
      expect(page1.body.meta).toEqual({ page: 1, limit: 2, total: 3, totalPages: 2 })
      expect(page9.status).toBe(200)
      expect(page9.body.data).toEqual([])
    })

    it('tìm theo tên không phân biệt hoa thường; % và _ là ký tự thường', async () => {
      const t = await team()
      await makeProject(t, 'Kế hoạch Marketing')
      await makeProject(t, 'Giảm 50% chi phí')
      await makeProject(t, 'Giảm 505 chi phí')
      const byName = await get(t.owner, `${base(t.workspaceId)}?q=MARKETING`)
      expect(byName.body.data.map((p: { name: string }) => p.name)).toEqual(['Kế hoạch Marketing'])
      const percent = await get(t.owner, `${base(t.workspaceId)}?q=${encodeURIComponent('50%')}`)
      expect(percent.body.data.map((p: { name: string }) => p.name)).toEqual(['Giảm 50% chi phí'])
    })

    it.each([
      ['page=0', 'page=0'],
      ['limit=101', 'limit=101'],
      ['archive lạ', 'archive=xyz'],
      ['khóa lạ', 'sort=name'],
      ['page lặp khóa', 'page=1&page=2'],
    ])('query sai (%s): 400', async (_label, qs) => {
      const t = await team()
      const res = await get(t.owner, `${base(t.workspaceId)}?${qs}`)
      expect(res.status).toBe(400)
      expect(res.body.error.code).toBe('VALIDATION_ERROR')
    })

    it('mã project không phải UUID: 400', async () => {
      const t = await team()
      const res = await get(t.owner, `${base(t.workspaceId)}/khong-phai-uuid`)
      expect(res.status).toBe(400)
    })

    it('chi tiết trả đúng project, kể cả khi đã lưu trữ', async () => {
      const t = await team()
      const project = await makeProject(t)
      await send('post', t.owner, `${base(t.workspaceId)}/${project.id}/archive`, { version: 1 })
      const res = await get(t.owner, `${base(t.workspaceId)}/${project.id}`)
      expect(res.status).toBe(200)
      expect(res.body.data.effectiveArchived).toBe(true)
      expect(res.body.data.archivedAt).not.toBeNull()
    })
  })

  describe('lưu trữ và bộ lọc archive theo hiệu lực', () => {
    it('mặc định chỉ hiện project active; archived và all lọc đúng', async () => {
      const t = await team()
      const keep = await makeProject(t, 'Còn dùng')
      const old = await makeProject(t, 'Đã cất')
      await send('post', t.owner, `${base(t.workspaceId)}/${old.id}/archive`, { version: 1 })

      const names = async (qs: string) =>
        (await get(t.owner, `${base(t.workspaceId)}${qs}`)).body.data.map((p: { name: string }) => p.name).sort()
      expect(await names('')).toEqual(['Còn dùng'])
      expect(await names('?archive=archived')).toEqual(['Đã cất'])
      expect(await names('?archive=all')).toEqual(['Còn dùng', 'Đã cất'])
      expect(keep.id).toBeTruthy()
    })

    it('nhóm lưu trữ: project vẫn active theo cờ riêng nhưng effectiveArchived=true, mặc định danh sách rỗng', async () => {
      const t = await team()
      const project = await makeProject(t)
      await archiveWorkspace(t)

      expect((await get(t.owner, base(t.workspaceId))).body.data).toEqual([])
      const archived = await get(t.owner, `${base(t.workspaceId)}?archive=archived`)
      expect(archived.body.data).toHaveLength(1)
      expect(archived.body.data[0]).toMatchObject({ id: project.id, archivedAt: null, effectiveArchived: true })
      const detail = await get(t.owner, `${base(t.workspaceId)}/${project.id}`)
      expect(detail.body.data.effectiveArchived).toBe(true)
      expect(detail.body.data.archivedAt).toBeNull()
    })

    it('khôi phục nhóm không đổi cờ riêng của project', async () => {
      const t = await team()
      const alone = await makeProject(t, 'Bị cất riêng')
      const normal = await makeProject(t, 'Bình thường')
      await send('post', t.owner, `${base(t.workspaceId)}/${alone.id}/archive`, { version: 1 })
      await archiveWorkspace(t)
      await send('post', t.owner, `/api/workspaces/${t.workspaceId}/restore`)

      const aloneDetail = await get(t.owner, `${base(t.workspaceId)}/${alone.id}`)
      const normalDetail = await get(t.owner, `${base(t.workspaceId)}/${normal.id}`)
      expect(aloneDetail.body.data.effectiveArchived).toBe(true)
      expect(normalDetail.body.data.effectiveArchived).toBe(false)
    })

    it('archive: tăng version, đặt archivedAt; archive lần hai ALREADY_ARCHIVED', async () => {
      const t = await team()
      const project = await makeProject(t)
      const res = await send('post', t.owner, `${base(t.workspaceId)}/${project.id}/archive`, { version: 1 })
      expect(res.status).toBe(200)
      expect(res.body.data).toMatchObject({ version: 2, effectiveArchived: true })
      expect(res.body.data.archivedAt).not.toBeNull()

      const again = await send('post', t.owner, `${base(t.workspaceId)}/${project.id}/archive`, { version: 2 })
      expect(again.status).toBe(409)
      expect(again.body.error.code).toBe('ALREADY_ARCHIVED')
    })

    it('restore: xóa archivedAt, tăng version; restore project chưa lưu trữ NOT_ARCHIVED', async () => {
      const t = await team()
      const project = await makeProject(t)
      const notYet = await send('post', t.owner, `${base(t.workspaceId)}/${project.id}/restore`, { version: 1 })
      expect(notYet.status).toBe(409)
      expect(notYet.body.error.code).toBe('NOT_ARCHIVED')

      await send('post', t.owner, `${base(t.workspaceId)}/${project.id}/archive`, { version: 1 })
      const res = await send('post', t.owner, `${base(t.workspaceId)}/${project.id}/restore`, { version: 2 })
      expect(res.status).toBe(200)
      expect(res.body.data).toMatchObject({ version: 3, archivedAt: null, effectiveArchived: false })
    })

    it('trong nhóm đã lưu trữ, archive/restore/sửa project đều bị WORKSPACE_ARCHIVED', async () => {
      const t = await team()
      const project = await makeProject(t)
      await archiveWorkspace(t)
      for (const [method, path, body] of [
        ['post', `${base(t.workspaceId)}/${project.id}/archive`, { version: 1 }],
        ['post', `${base(t.workspaceId)}/${project.id}/restore`, { version: 1 }],
        ['patch', `${base(t.workspaceId)}/${project.id}`, { version: 1, name: 'Mới' }],
      ] as const) {
        const res = await send(method, t.owner, path, body)
        expect(res.status).toBe(409)
        expect(res.body.error.code).toBe('WORKSPACE_ARCHIVED')
      }
    })

    it('member/viewer không lưu trữ hay khôi phục được: 403', async () => {
      const t = await team({ member: true, viewer: true })
      const project = await makeProject(t)
      for (const who of [t.member, t.viewer]) {
        const res = await send('post', who, `${base(t.workspaceId)}/${project.id}/archive`, { version: 1 })
        expect(res.status).toBe(403)
      }
      const row = await pool.query('SELECT archived_at, version FROM projects WHERE id = $1', [project.id])
      expect(row.rows[0]).toMatchObject({ archived_at: null, version: 1 })
    })
  })

  describe('sửa project và khóa lạc quan', () => {
    it('sửa tên và mô tả: 200, version tăng, updatedAt đổi', async () => {
      const t = await team()
      const project = await makeProject(t)
      const before = (await get(t.owner, `${base(t.workspaceId)}/${project.id}`)).body.data
      const res = await send('patch', t.owner, `${base(t.workspaceId)}/${project.id}`, {
        version: 1,
        name: 'Tên mới',
        description: 'Mô tả mới',
      })
      expect(res.status).toBe(200)
      expect(res.body.data).toMatchObject({ name: 'Tên mới', description: 'Mô tả mới', version: 2 })
      expect(new Date(res.body.data.updatedAt).getTime()).toBeGreaterThanOrEqual(new Date(before.updatedAt).getTime())
    })

    it('chỉ gửi một field thì field kia giữ nguyên; xóa mô tả bằng chuỗi rỗng', async () => {
      const t = await team()
      const project = await makeProject(t, 'Giữ tên', 'Có mô tả')
      const onlyName = await send('patch', t.owner, `${base(t.workspaceId)}/${project.id}`, { version: 1, name: 'Tên khác' })
      expect(onlyName.body.data).toMatchObject({ name: 'Tên khác', description: 'Có mô tả' })
      const cleared = await send('patch', t.owner, `${base(t.workspaceId)}/${project.id}`, { version: 2, description: '' })
      expect(cleared.body.data).toMatchObject({ name: 'Tên khác', description: '', version: 3 })
    })

    it('gửi giá trị giống cũ vẫn tăng version (docs/API.md mục 10)', async () => {
      const t = await team()
      const project = await makeProject(t)
      const res = await send('patch', t.owner, `${base(t.workspaceId)}/${project.id}`, { version: 1, name: 'Dự án A' })
      expect(res.status).toBe(200)
      expect(res.body.data.version).toBe(2)
    })

    it('XUNG ĐỘT: An lưu trước thành version 2, Bình còn gửi version 1 thì 409 VERSION_CONFLICT và dữ liệu của An không mất', async () => {
      const t = await team({ admin: true })
      const project = await makeProject(t)
      const an = await send('patch', t.owner, `${base(t.workspaceId)}/${project.id}`, { version: 1, name: 'Bản của An' })
      expect(an.status).toBe(200)
      const binh = await send('patch', t.admin, `${base(t.workspaceId)}/${project.id}`, { version: 1, name: 'Bản của Bình' })
      expect(binh.status).toBe(409)
      expect(binh.body.error.code).toBe('VERSION_CONFLICT')
      const row = await pool.query('SELECT name, version FROM projects WHERE id = $1', [project.id])
      expect(row.rows[0]).toMatchObject({ name: 'Bản của An', version: 2 })
    })

    it('archive với version cũ cũng bị VERSION_CONFLICT', async () => {
      const t = await team()
      const project = await makeProject(t)
      await send('patch', t.owner, `${base(t.workspaceId)}/${project.id}`, { version: 1, name: 'Đã đổi' })
      const res = await send('post', t.owner, `${base(t.workspaceId)}/${project.id}/archive`, { version: 1 })
      expect(res.status).toBe(409)
      expect(res.body.error.code).toBe('VERSION_CONFLICT')
    })

    it('version lớn hơn hiện tại cũng là xung đột (không coi là "mới hơn")', async () => {
      const t = await team()
      const project = await makeProject(t)
      const res = await send('patch', t.owner, `${base(t.workspaceId)}/${project.id}`, { version: 5, name: 'X' })
      expect(res.status).toBe(409)
      expect(res.body.error.code).toBe('VERSION_CONFLICT')
    })

    it('HAI REQUEST ĐỒNG THỜI cùng version: đúng một cái thành công, cái kia 409, version cuối là 2', async () => {
      const t = await team({ admin: true })
      const project = await makeProject(t)
      const path = `${base(t.workspaceId)}/${project.id}`
      const [a, b] = await Promise.all([
        send('patch', t.owner, path, { version: 1, name: 'Từ owner' }),
        send('patch', t.admin, path, { version: 1, name: 'Từ admin' }),
      ])
      expect([a.status, b.status].sort()).toEqual([200, 409])
      const row = await pool.query('SELECT version FROM projects WHERE id = $1', [project.id])
      expect(row.rows[0].version).toBe(2)
    })

    it('sửa project đã lưu trữ riêng: 409 PROJECT_ARCHIVED; khôi phục xong sửa lại được', async () => {
      const t = await team()
      const project = await makeProject(t)
      await send('post', t.owner, `${base(t.workspaceId)}/${project.id}/archive`, { version: 1 })
      const blocked = await send('patch', t.owner, `${base(t.workspaceId)}/${project.id}`, { version: 2, name: 'X' })
      expect(blocked.status).toBe(409)
      expect(blocked.body.error.code).toBe('PROJECT_ARCHIVED')
      await send('post', t.owner, `${base(t.workspaceId)}/${project.id}/restore`, { version: 2 })
      const ok = await send('patch', t.owner, `${base(t.workspaceId)}/${project.id}`, { version: 3, name: 'Đã sửa' })
      expect(ok.status).toBe(200)
    })

    it('member/viewer bị 403 khi sửa, dữ liệu không đổi', async () => {
      const t = await team({ member: true, viewer: true })
      const project = await makeProject(t)
      for (const who of [t.member, t.viewer]) {
        const res = await send('patch', who, `${base(t.workspaceId)}/${project.id}`, { version: 1, name: 'Trộm' })
        expect(res.status).toBe(403)
      }
      const row = await pool.query('SELECT name, version FROM projects WHERE id = $1', [project.id])
      expect(row.rows[0]).toMatchObject({ name: 'Dự án A', version: 1 })
    })

    it('thứ tự lỗi: người ngoài nhóm 404 trước, member 403 trước cả project không tồn tại', async () => {
      const t = await team({ member: true })
      const stranger = await actor('la')
      expect((await send('patch', stranger, `${base(t.workspaceId)}/${UNKNOWN_ID}`, { version: 1, name: 'X' })).status).toBe(404)
      expect((await send('patch', t.member, `${base(t.workspaceId)}/${UNKNOWN_ID}`, { version: 1, name: 'X' })).status).toBe(403)
      expect((await send('patch', t.owner, `${base(t.workspaceId)}/${UNKNOWN_ID}`, { version: 1, name: 'X' })).status).toBe(404)
    })

    it.each([
      ['thiếu version', { name: 'X' }],
      ['chỉ có version', { version: 1 }],
      ['body rỗng', {}],
      ['version là chuỗi', { version: '1', name: 'X' }],
      ['version 0', { version: 0, name: 'X' }],
      ['version âm', { version: -1, name: 'X' }],
      ['version thực', { version: 1.5, name: 'X' }],
      ['version vượt int32', { version: 2_147_483_648, name: 'X' }],
      ['tên rỗng', { version: 1, name: ' ' }],
      ['mô tả null', { version: 1, description: null }],
      ['field lạ archivedAt', { version: 1, name: 'X', archivedAt: null }],
      ['field lạ createdBy', { version: 1, name: 'X', createdBy: UNKNOWN_ID }],
    ])('PATCH sai (%s): 400 và dữ liệu không đổi', async (_label, body) => {
      const t = await team()
      const project = await makeProject(t)
      const res = await send('patch', t.owner, `${base(t.workspaceId)}/${project.id}`, body)
      expect(res.status).toBe(400)
      expect(res.body.error.code).toBe('VALIDATION_ERROR')
      const row = await pool.query('SELECT name, version FROM projects WHERE id = $1', [project.id])
      expect(row.rows[0]).toMatchObject({ name: 'Dự án A', version: 1 })
    })

    it('archive thiếu version hoặc có field lạ: 400', async () => {
      const t = await team()
      const project = await makeProject(t)
      const path = `${base(t.workspaceId)}/${project.id}/archive`
      expect((await send('post', t.owner, path, {})).status).toBe(400)
      expect((await send('post', t.owner, path, { version: 1, name: 'X' })).status).toBe(400)
    })

    it('version chạm trần int32: rollback, báo INTERNAL_ERROR, không tràn và không reset', async () => {
      const t = await team()
      const project = await makeProject(t)
      await pool.query('UPDATE projects SET version = 2147483647 WHERE id = $1', [project.id])
      const res = await send('patch', t.owner, `${base(t.workspaceId)}/${project.id}`, { version: 2_147_483_647, name: 'X' })
      expect(res.status).toBe(500)
      expect(res.body.error.code).toBe('INTERNAL_ERROR')
      const row = await pool.query('SELECT name, version FROM projects WHERE id = $1', [project.id])
      expect(row.rows[0]).toMatchObject({ name: 'Dự án A', version: 2_147_483_647 })
    })

    it('sửa đồng thời với lưu trữ nhóm: nếu nhóm lưu trữ trước thì sửa bị chặn, nếu sửa trước thì hợp lệ', async () => {
      const t = await team()
      const project = await makeProject(t)
      const [rename, archive] = await Promise.all([
        send('patch', t.owner, `${base(t.workspaceId)}/${project.id}`, { version: 1, name: 'Đổi tên' }),
        archiveWorkspace(t),
      ])
      expect(archive.status).toBe(200)
      expect([200, 409]).toContain(rename.status)
      const row = await pool.query('SELECT name FROM projects WHERE id = $1', [project.id])
      expect(row.rows[0].name).toBe(rename.status === 200 ? 'Đổi tên' : 'Dự án A')
      if (rename.status === 409) expect(rename.body.error.code).toBe('WORKSPACE_ARCHIVED')
    })

    it('thiếu CSRF khi sửa: 403, dữ liệu không đổi', async () => {
      const t = await team()
      const project = await makeProject(t)
      const res = await request(app)
        .patch(`${base(t.workspaceId)}/${project.id}`)
        .set({ ...writeHeaders, Cookie: `${COOKIE}=${t.owner.token}` })
        .send({ version: 1, name: 'X' })
      expect(res.status).toBe(403)
      expect(res.body.error.code).toBe('CSRF_INVALID')
    })
  })

  describe('ràng buộc ở database', () => {
    it('CHECK chặn dữ liệu sai dù đi thẳng vào SQL (tên rỗng, tên thừa khoảng trắng, version 0)', async () => {
      const t = await team()
      const insert = (name: string, version = 1) =>
        pool.query(
          'INSERT INTO projects(id, workspace_id, name, created_by, version) VALUES (gen_random_uuid(), $1, $2, $3, $4)',
          [t.workspaceId, name, t.owner.id, version],
        )
      await expect(insert('')).rejects.toThrow()
      await expect(insert(' có khoảng trắng ')).rejects.toThrow()
      await expect(insert('hợp lệ', 0)).rejects.toThrow()
    })

    it('không xóa vật lý được workspace còn project (ON DELETE RESTRICT)', async () => {
      const t = await team()
      await makeProject(t)
      await expect(pool.query('DELETE FROM workspaces WHERE id = $1', [t.workspaceId])).rejects.toThrow()
    })
  })
})
