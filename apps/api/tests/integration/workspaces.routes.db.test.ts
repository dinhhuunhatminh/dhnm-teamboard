import { existsSync } from 'node:fs'
import request from 'supertest'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { createApp } from '../../src/app.js'
import { createDb } from '../../src/db/client.js'
import { createPool } from '../../src/db/pool.js'
import { createSession, createUser } from '../../src/modules/auth/auth.repository.js'
import { createWorkspace } from '../../src/modules/workspaces/workspaces.service.js'
import { generateCsrfToken, generateSessionToken } from '../../src/security/tokens.js'

if (existsSync('.env')) {
  process.loadEnvFile('.env')
}

const testDatabaseUrl = process.env.TEST_DATABASE_URL

const SUFFIX = '@ws-routes-test.example'
const ORIGIN = 'https://app.example.com'
const COOKIE = 'teamboard_session_dev'
const writeHeaders = { Origin: ORIGIN, 'X-TeamBoard-Client': 'web', 'Content-Type': 'application/json' }
const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000'

type Actor = { id: string; token: string; csrf: string }

describe.skipIf(!testDatabaseUrl)('endpoint workspace trên PostgreSQL thật', () => {
  const pool = createPool(testDatabaseUrl ?? 'postgres://invalid')
  const db = createDb(pool)
  const noLimit = { generalPerMinute: 100_000, authPerMinute: 100_000 }
  const app = createApp({
    pool,
    auth: { db, sessionCookie: { name: COOKIE, secure: false } },
    trustedFrontendOrigins: [ORIGIN],
    rateLimit: noLimit,
  })

  // Tạo user và phiên thẳng bằng repository (không băm mật khẩu thật) để test nhanh.
  async function actor(label: string): Promise<Actor> {
    const user = await createUser(db, { email: `${label}${SUFFIX}`, passwordHash: 'scrypt$demo$khong-phai-hash-that' })
    const { token, tokenHash } = generateSessionToken()
    const csrf = generateCsrfToken()
    await createSession(db, { userId: user.id, tokenHash, csrfToken: csrf })
    return { id: user.id, token, csrf }
  }

  const get = (who: Actor, path: string) => request(app).get(path).set('Cookie', `${COOKIE}=${who.token}`)
  const send = (method: 'post' | 'patch', who: Actor, path: string, body: unknown) =>
    request(app)[method](path)
      .set({ ...writeHeaders, Cookie: `${COOKIE}=${who.token}`, 'X-CSRF-Token': who.csrf })
      .send(body as object)

  // Tạo nhóm qua API rồi gán vai trò cho người khác bằng SQL (endpoint mời/đổi vai trò thuộc bước sau).
  async function newWorkspace(owner: Actor, name = 'Nhóm thử') {
    const res = await send('post', owner, '/api/workspaces', { name })
    expect(res.status).toBe(201)
    return res.body.data.id as string
  }
  async function addMember(workspaceId: string, who: Actor, role: 'admin' | 'member' | 'viewer') {
    await pool.query('INSERT INTO memberships(workspace_id, user_id, role) VALUES ($1, $2, $3)', [
      workspaceId,
      who.id,
      role,
    ])
  }

  beforeAll(async () => {
    const { rows } = await pool.query<{ db: string }>('SELECT current_database() AS db')
    expect(rows[0]!.db).toMatch(/^teamboard_.*_test$/)
  })

  // Dọn đúng dữ liệu của file này, theo thứ tự khóa ngoại: membership → workspace → user.
  afterEach(async () => {
    const { rows } = await pool.query<{ workspace_id: string }>(
      `SELECT DISTINCT m.workspace_id FROM memberships m JOIN users u ON u.id = m.user_id WHERE u.email LIKE $1`,
      [`%${SUFFIX}`],
    )
    const ids = rows.map(row => row.workspace_id)
    if (ids.length > 0) {
      await pool.query('DELETE FROM memberships WHERE workspace_id = ANY($1)', [ids])
      await pool.query('DELETE FROM workspaces WHERE id = ANY($1)', [ids])
    }
    await pool.query('DELETE FROM users WHERE email LIKE $1', [`%${SUFFIX}`])
  })

  afterAll(async () => {
    await pool.end()
  })

  describe('yêu cầu đăng nhập và CSRF', () => {
    it('chưa đăng nhập: mọi route trả 401 AUTH_REQUIRED', async () => {
      for (const res of [
        await request(app).get('/api/workspaces'),
        await request(app).get(`/api/workspaces/${UNKNOWN_ID}`),
        await request(app).post('/api/workspaces').set(writeHeaders).send({ name: 'X' }),
        await request(app).patch(`/api/workspaces/${UNKNOWN_ID}`).set(writeHeaders).send({ name: 'X' }),
        await request(app).post(`/api/workspaces/${UNKNOWN_ID}/archive`).set(writeHeaders).send({}),
        await request(app).post(`/api/workspaces/${UNKNOWN_ID}/restore`).set(writeHeaders).send({}),
      ]) {
        expect(res.status).toBe(401)
        expect(res.body.error.code).toBe('AUTH_REQUIRED')
      }
    })

    it('đã đăng nhập nhưng thiếu CSRF token: thao tác ghi bị 403 CSRF_INVALID và không tạo nhóm', async () => {
      const an = await actor('an')
      const res = await request(app)
        .post('/api/workspaces')
        .set({ ...writeHeaders, Cookie: `${COOKIE}=${an.token}` })
        .send({ name: 'Không CSRF' })

      expect(res.status).toBe(403)
      expect(res.body.error.code).toBe('CSRF_INVALID')
      const { rows } = await pool.query(`SELECT 1 FROM workspaces WHERE name = 'Không CSRF'`)
      expect(rows).toHaveLength(0)
    })
  })

  describe('POST /api/workspaces', () => {
    it('201: trả Workspace với role owner, và DB có đúng một membership owner của người tạo', async () => {
      const an = await actor('an')
      const res = await send('post', an, '/api/workspaces', { name: '  Nhóm của An  ' })

      expect(res.status).toBe(201)
      expect(res.body.data).toMatchObject({ name: 'Nhóm của An', role: 'owner', archivedAt: null })
      expect(res.body.data.id).toMatch(/^[0-9a-f-]{36}$/)
      expect(Object.keys(res.body.data).sort()).toEqual(
        ['archivedAt', 'createdAt', 'id', 'name', 'role', 'updatedAt'].sort(),
      )

      const { rows } = await pool.query('SELECT user_id, role FROM memberships WHERE workspace_id = $1', [
        res.body.data.id,
      ])
      expect(rows).toEqual([{ user_id: an.id, role: 'owner' }])
    })

    it('tên không hợp lệ bị 400 VALIDATION_ERROR theo từng field và không tạo gì', async () => {
      const an = await actor('an')
      for (const name of ['', '   ', 'a'.repeat(101), 123, null]) {
        const res = await send('post', an, '/api/workspaces', { name })
        expect(res.status, JSON.stringify(name)).toBe(400)
        expect(res.body.error.code).toBe('VALIDATION_ERROR')
        expect(res.body.error.fields[0].path).toBe('name')
      }
      // Đúng 100 ký tự là hợp lệ; emoji tính là 1 ký tự (đếm theo code point như PostgreSQL).
      expect((await send('post', an, '/api/workspaces', { name: '😀'.repeat(100) })).status).toBe(201)
      expect((await send('post', an, '/api/workspaces', { name: '😀'.repeat(101) })).status).toBe(400)

      // Chỉ đếm nhóm của chính người dùng này (các file test khác chạy song song và cũng tạo nhóm trong cùng database):
      // 4 yêu cầu sai và 1 yêu cầu 101 emoji không được tạo gì, chỉ còn nhóm 100 emoji.
      const owned = (await pool.query('SELECT count(*)::int AS n FROM memberships WHERE user_id = $1', [an.id])).rows[0].n
      expect(owned).toBe(1)
    })

    it('field ngoài danh sách (role, id, ownerId) bị từ chối, không âm thầm nhận', async () => {
      const an = await actor('an')
      const res = await send('post', an, '/api/workspaces', { name: 'Nhóm', role: 'admin', ownerId: UNKNOWN_ID })

      expect(res.status).toBe(400)
      const paths = res.body.error.fields.map((field: { path: string }) => field.path).sort()
      expect(paths).toEqual(['ownerId', 'role'])
    })

    it('hai nhóm được trùng tên', async () => {
      const an = await actor('an')
      await newWorkspace(an, 'Trùng tên')
      await newWorkspace(an, 'Trùng tên')
    })

    it('tạo nhóm nguyên tử: lỗi ở bước tạo membership thì không để lại nhóm không có owner', async () => {
      // Đếm theo tên riêng của test này: các file test khác chạy song song và cũng tạo nhóm trong cùng database.
      const countGhosts = async () =>
        (await pool.query("SELECT count(*)::int AS n FROM workspaces WHERE name = 'Nhóm ma'")).rows[0].n as number
      const before = await countGhosts()

      // userId không tồn tại: INSERT workspace thành công nhưng INSERT membership vi phạm khóa ngoại.
      await expect(createWorkspace(db, UNKNOWN_ID, 'Nhóm ma')).rejects.toThrow()

      expect(await countGhosts()).toBe(before)
    })
  })

  describe('GET /api/workspaces (danh sách)', () => {
    it('chỉ trả nhóm của chính người gọi, kèm role của họ trong từng nhóm', async () => {
      const an = await actor('an')
      const binh = await actor('binh')
      const anOwn = await newWorkspace(an, 'Của An')
      const binhOwn = await newWorkspace(binh, 'Của Bình')
      await addMember(binhOwn, an, 'viewer')

      const res = await get(an, '/api/workspaces')

      expect(res.status).toBe(200)
      const byId = Object.fromEntries(res.body.data.map((w: { id: string; role: string }) => [w.id, w.role]))
      expect(byId).toEqual({ [anOwn]: 'owner', [binhOwn]: 'viewer' })

      const binhView = await get(binh, '/api/workspaces')
      expect(binhView.body.data.map((w: { id: string }) => w.id)).toEqual([binhOwn])
    })

    it('người chưa thuộc nhóm nào nhận danh sách rỗng với meta đúng', async () => {
      const an = await actor('an')
      const res = await get(an, '/api/workspaces')
      expect(res.body).toEqual({ data: [], meta: { page: 1, limit: 20, total: 0, totalPages: 0 } })
    })

    it('sắp xếp mới nhất trước và phân trang đúng, trang vượt dữ liệu trả rỗng', async () => {
      const an = await actor('an')
      const ids: string[] = []
      for (let i = 1; i <= 5; i++) ids.push(await newWorkspace(an, `Nhóm ${i}`))

      const page1 = await get(an, '/api/workspaces?limit=2&page=1')
      const page3 = await get(an, '/api/workspaces?limit=2&page=3')
      const page9 = await get(an, '/api/workspaces?limit=2&page=9')

      expect(page1.body.meta).toEqual({ page: 1, limit: 2, total: 5, totalPages: 3 })
      expect(page1.body.data.map((w: { name: string }) => w.name)).toEqual(['Nhóm 5', 'Nhóm 4'])
      expect(page3.body.data.map((w: { name: string }) => w.name)).toEqual(['Nhóm 1'])
      expect(page9.status).toBe(200)
      expect(page9.body.data).toEqual([])
    })

    it('lọc archive=active|archived|all, mặc định chỉ nhóm đang hoạt động', async () => {
      const an = await actor('an')
      const live = await newWorkspace(an, 'Đang chạy')
      const old = await newWorkspace(an, 'Đã cất')
      expect((await send('post', an, `/api/workspaces/${old}/archive`, {})).status).toBe(200)

      const ids = async (qs: string) =>
        (await get(an, `/api/workspaces${qs}`)).body.data.map((w: { id: string }) => w.id).sort()

      expect(await ids('')).toEqual([live])
      expect(await ids('?archive=active')).toEqual([live])
      expect(await ids('?archive=archived')).toEqual([old])
      expect(await ids('?archive=all')).toEqual([live, old].sort())
    })

    it('tìm theo tên không phân biệt hoa thường; %, _ và \\ được coi là ký tự thường', async () => {
      const an = await actor('an')
      await newWorkspace(an, 'Kế hoạch Quý 1')
      await newWorkspace(an, 'Giảm giá 50% mùa hè')
      await newWorkspace(an, 'tên_có_gạch')
      await newWorkspace(an, 'tenXcoXgach')

      const names = async (q: string) =>
        (await get(an, `/api/workspaces?q=${encodeURIComponent(q)}`)).body.data.map((w: { name: string }) => w.name)

      expect(await names('KẾ HOẠCH')).toEqual(['Kế hoạch Quý 1'])
      expect(await names('50%')).toEqual(['Giảm giá 50% mùa hè'])
      // Nếu _ bị coi là ký tự đại diện thì "tên_có" sẽ khớp cả "tenXco…" không dấu; ở đây chỉ khớp đúng một nhóm.
      expect(await names('_có_')).toEqual(['tên_có_gạch'])
      expect(await names('%')).toEqual(['Giảm giá 50% mùa hè'])
      expect(await names('\\')).toEqual([])
      // q rỗng sau trim = không tìm kiếm.
      expect((await names('   ')).length).toBe(4)
    })

    it('query sai bị 400 với path có tiền tố query.: khóa lạ, số sai, lặp khóa', async () => {
      const an = await actor('an')
      const cases: [string, string][] = [
        ['?sort=name', 'query.sort'],
        ['?page=0', 'query.page'],
        ['?page=1.5', 'query.page'],
        ['?page=1e2', 'query.page'],
        ['?page=-1', 'query.page'],
        ['?page=', 'query.page'],
        ['?limit=101', 'query.limit'],
        ['?archive=deleted', 'query.archive'],
        ['?page=1&page=2', 'query.page'],
        [`?q=${'a'.repeat(101)}`, 'query.q'],
      ]
      for (const [qs, path] of cases) {
        const res = await get(an, `/api/workspaces${qs}`)
        expect(res.status, qs).toBe(400)
        expect(res.body.error.code).toBe('VALIDATION_ERROR')
        expect(res.body.error.fields.map((f: { path: string }) => f.path), qs).toContain(path)
      }
    })
  })

  describe('GET /api/workspaces/:id', () => {
    it('thành viên mọi vai trò xem được, kể cả nhóm đã lưu trữ, và thấy role của chính mình', async () => {
      const an = await actor('an')
      const binh = await actor('binh')
      const id = await newWorkspace(an)
      await addMember(id, binh, 'viewer')
      await send('post', an, `/api/workspaces/${id}/archive`, {})

      const res = await get(binh, `/api/workspaces/${id}`)

      expect(res.status).toBe(200)
      expect(res.body.data).toMatchObject({ id, role: 'viewer' })
      expect(res.body.data.archivedAt).not.toBeNull()
    })

    it('người ngoài nhóm và nhóm không tồn tại cho CÙNG một 404, không lộ nhóm có tồn tại', async () => {
      const an = await actor('an')
      const outsider = await actor('nguoi-la')
      const id = await newWorkspace(an)

      const real = await get(outsider, `/api/workspaces/${id}`)
      const fake = await get(outsider, `/api/workspaces/${UNKNOWN_ID}`)

      expect(real.status).toBe(404)
      expect(fake.status).toBe(404)
      expect(real.body.error.code).toBe('NOT_FOUND')
      expect(real.body.error.message).toBe(fake.body.error.message)
    })

    it('id sai định dạng bị 400 với path params.workspaceId; query lạ bị 400', async () => {
      const an = await actor('an')
      const bad = await get(an, '/api/workspaces/khong-phai-uuid')
      expect(bad.status).toBe(400)
      expect(bad.body.error.fields[0].path).toBe('params.workspaceId')

      const id = await newWorkspace(an)
      expect((await get(an, `/api/workspaces/${id}?x=1`)).status).toBe(400)
    })
  })

  describe('PATCH /api/workspaces/:id (đổi tên)', () => {
    it('owner và admin đổi được tên; tên được trim và updatedAt tăng', async () => {
      const an = await actor('an')
      const binh = await actor('binh')
      const id = await newWorkspace(an, 'Tên cũ')
      await addMember(id, binh, 'admin')
      const created = (await get(an, `/api/workspaces/${id}`)).body.data

      const byOwner = await send('patch', an, `/api/workspaces/${id}`, { name: '  Tên mới  ' })
      const byAdmin = await send('patch', binh, `/api/workspaces/${id}`, { name: 'Do admin đổi' })

      expect(byOwner.status).toBe(200)
      expect(byOwner.body.data).toMatchObject({ name: 'Tên mới', role: 'owner' })
      expect(Date.parse(byOwner.body.data.updatedAt)).toBeGreaterThan(Date.parse(created.updatedAt))
      expect(byAdmin.status).toBe(200)
      expect(byAdmin.body.data).toMatchObject({ name: 'Do admin đổi', role: 'admin' })
      expect(byAdmin.body.data.createdAt).toBe(created.createdAt)
    })

    it('member và viewer bị 403 FORBIDDEN, người ngoài nhóm bị 404; tên không đổi', async () => {
      const an = await actor('an')
      const member = await actor('member')
      const viewer = await actor('viewer')
      const outsider = await actor('nguoi-la')
      const id = await newWorkspace(an, 'Giữ nguyên')
      await addMember(id, member, 'member')
      await addMember(id, viewer, 'viewer')

      for (const who of [member, viewer]) {
        const res = await send('patch', who, `/api/workspaces/${id}`, { name: 'Bị đổi' })
        expect(res.status).toBe(403)
        expect(res.body.error.code).toBe('FORBIDDEN')
      }
      const out = await send('patch', outsider, `/api/workspaces/${id}`, { name: 'Bị đổi' })
      expect(out.status).toBe(404)

      const { rows } = await pool.query('SELECT name FROM workspaces WHERE id = $1', [id])
      expect(rows[0].name).toBe('Giữ nguyên')
    })

    it('nhóm đã lưu trữ bị 409 WORKSPACE_ARCHIVED; tên sai bị 400; field lạ (version, role) bị 400', async () => {
      const an = await actor('an')
      const id = await newWorkspace(an)

      expect((await send('patch', an, `/api/workspaces/${id}`, { name: '' })).status).toBe(400)
      expect((await send('patch', an, `/api/workspaces/${id}`, {})).status).toBe(400)
      expect((await send('patch', an, `/api/workspaces/${id}`, { name: 'X', role: 'owner' })).status).toBe(400)

      await send('post', an, `/api/workspaces/${id}/archive`, {})
      const res = await send('patch', an, `/api/workspaces/${id}`, { name: 'Muộn rồi' })
      expect(res.status).toBe(409)
      expect(res.body.error.code).toBe('WORKSPACE_ARCHIVED')
    })

    it('kiểm lại quyền SAU KHI có khóa: admin đang chờ khóa mà bị gỡ quyền thì không đổi được tên', async () => {
      const an = await actor('an')
      const binh = await actor('binh')
      const id = await newWorkspace(an, 'Tên gốc')
      await addMember(id, binh, 'admin')

      // Một connection khác giữ khóa nhóm, y như một thao tác khác đang chạy dở.
      const holder = await pool.connect()
      try {
        await holder.query('BEGIN')
        await holder.query('SELECT 1 FROM workspaces WHERE id = $1 FOR UPDATE', [id])

        // Admin gửi yêu cầu đổi tên: phải chờ khóa (lúc gửi, admin vẫn còn quyền).
        const pending = send('patch', binh, `/api/workspaces/${id}`, { name: 'Admin cố đổi' }).then(res => res)
        await new Promise(resolve => setTimeout(resolve, 300))

        // Trong lúc chờ, owner gỡ quyền admin rồi commit.
        await holder.query('DELETE FROM memberships WHERE workspace_id = $1 AND user_id = $2', [id, binh.id])
        await holder.query('COMMIT')

        const res = await pending
        expect(res.status).toBe(404)
      } finally {
        holder.release()
      }
      const { rows } = await pool.query('SELECT name FROM workspaces WHERE id = $1', [id])
      expect(rows[0].name).toBe('Tên gốc')
    })
  })

  describe('POST archive / restore', () => {
    it('owner lưu trữ rồi khôi phục: archivedAt đặt rồi xóa, updatedAt đổi', async () => {
      const an = await actor('an')
      const id = await newWorkspace(an)

      const archived = await send('post', an, `/api/workspaces/${id}/archive`, {})
      expect(archived.status).toBe(200)
      expect(archived.body.data.archivedAt).not.toBeNull()

      const restored = await send('post', an, `/api/workspaces/${id}/restore`, {})
      expect(restored.status).toBe(200)
      expect(restored.body.data.archivedAt).toBeNull()
      expect(Date.parse(restored.body.data.updatedAt)).toBeGreaterThanOrEqual(
        Date.parse(archived.body.data.updatedAt),
      )
    })

    it('admin, member, viewer bị 403; người ngoài nhóm bị 404; trạng thái không đổi', async () => {
      const an = await actor('an')
      const admin = await actor('admin')
      const member = await actor('member')
      const viewer = await actor('viewer')
      const outsider = await actor('nguoi-la')
      const id = await newWorkspace(an)
      await addMember(id, admin, 'admin')
      await addMember(id, member, 'member')
      await addMember(id, viewer, 'viewer')

      for (const who of [admin, member, viewer]) {
        const res = await send('post', who, `/api/workspaces/${id}/archive`, {})
        expect(res.status).toBe(403)
        expect(res.body.error.code).toBe('FORBIDDEN')
      }
      expect((await send('post', outsider, `/api/workspaces/${id}/archive`, {})).status).toBe(404)

      await send('post', an, `/api/workspaces/${id}/archive`, {})
      for (const who of [admin, member, viewer]) {
        expect((await send('post', who, `/api/workspaces/${id}/restore`, {})).status).toBe(403)
      }
      expect((await get(an, `/api/workspaces/${id}`)).body.data.archivedAt).not.toBeNull()
    })

    it('lưu trữ nhóm đã lưu trữ: 409 ALREADY_ARCHIVED; khôi phục nhóm đang chạy: 409 NOT_ARCHIVED', async () => {
      const an = await actor('an')
      const id = await newWorkspace(an)

      const noop = await send('post', an, `/api/workspaces/${id}/restore`, {})
      expect(noop.status).toBe(409)
      expect(noop.body.error.code).toBe('NOT_ARCHIVED')

      await send('post', an, `/api/workspaces/${id}/archive`, {})
      const twice = await send('post', an, `/api/workspaces/${id}/archive`, {})
      expect(twice.status).toBe(409)
      expect(twice.body.error.code).toBe('ALREADY_ARCHIVED')
    })

    it('body phải là {}: dữ liệu thừa bị 400', async () => {
      const an = await actor('an')
      const id = await newWorkspace(an)
      const res = await send('post', an, `/api/workspaces/${id}/archive`, { reason: 'x' })
      expect(res.status).toBe(400)
    })

    it('hai request lưu trữ đồng thời: đúng một thành công, một nhận ALREADY_ARCHIVED (không lưu trữ hai lần)', async () => {
      const an = await actor('an')
      const id = await newWorkspace(an)

      const [a, b] = await Promise.all([
        send('post', an, `/api/workspaces/${id}/archive`, {}),
        send('post', an, `/api/workspaces/${id}/archive`, {}),
      ])

      expect([a.status, b.status].sort()).toEqual([200, 409])
      const loser = a.status === 409 ? a : b
      expect(loser.body.error.code).toBe('ALREADY_ARCHIVED')
    })

    it('đổi tên và lưu trữ đồng thời: kết quả luôn nhất quán theo thứ tự lấy khóa', async () => {
      const an = await actor('an')
      const binh = await actor('binh')
      const id = await newWorkspace(an, 'Gốc')
      await addMember(id, binh, 'admin')

      const [rename, archive] = await Promise.all([
        send('patch', binh, `/api/workspaces/${id}`, { name: 'Đổi tên' }),
        send('post', an, `/api/workspaces/${id}/archive`, {}),
      ])

      // Archive luôn thành công. Đổi tên thành công nếu lấy khóa trước, bị WORKSPACE_ARCHIVED nếu sau; không có kết quả nào khác.
      expect(archive.status).toBe(200)
      expect([200, 409]).toContain(rename.status)
      const { rows } = await pool.query('SELECT name, archived_at FROM workspaces WHERE id = $1', [id])
      expect(rows[0].archived_at).not.toBeNull()
      expect(rows[0].name).toBe(rename.status === 200 ? 'Đổi tên' : 'Gốc')
      if (rename.status === 409) expect(rename.body.error.code).toBe('WORKSPACE_ARCHIVED')
    })
  })
})
