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

const SUFFIX = '@members-test.example'
const ORIGIN = 'https://app.example.com'
const COOKIE = 'teamboard_session_dev'
const writeHeaders = { Origin: ORIGIN, 'X-TeamBoard-Client': 'web', 'Content-Type': 'application/json' }
const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000'

type Actor = { id: string; email: string; token: string; csrf: string }
type Role = 'owner' | 'admin' | 'member' | 'viewer'

describe.skipIf(!testDatabaseUrl)('thành viên và chuyển owner trên PostgreSQL thật', () => {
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

  // Dựng nhóm qua API (người tạo là owner), thêm các thành viên khác bằng SQL (lời mời có ở lát 6.3).
  async function team(roles: Partial<Record<'admin' | 'admin2' | 'member' | 'viewer', true>> = {}) {
    const owner = await actor('chu')
    const created = await send('post', owner, '/api/workspaces', { name: 'Nhóm thử' })
    expect(created.status).toBe(201)
    const workspaceId = created.body.data.id as string
    const people: Record<string, Actor> = {}
    const mapping: Array<[keyof typeof roles, Role]> = [
      ['admin', 'admin'],
      ['admin2', 'admin'],
      ['member', 'member'],
      ['viewer', 'viewer'],
    ]
    for (const [label, role] of mapping) {
      if (!roles[label]) continue
      const person = await actor(String(label))
      await pool.query('INSERT INTO memberships(workspace_id, user_id, role) VALUES ($1, $2, $3)', [
        workspaceId,
        person.id,
        role,
      ])
      people[label] = person
    }
    return { workspaceId, owner, ...people } as {
      workspaceId: string
      owner: Actor
      admin: Actor
      admin2: Actor
      member: Actor
      viewer: Actor
    }
  }

  const roleOf = async (workspaceId: string, who: Actor) => {
    const { rows } = await pool.query<{ role: string }>(
      'SELECT role FROM memberships WHERE workspace_id = $1 AND user_id = $2',
      [workspaceId, who.id],
    )
    return rows[0]?.role ?? null
  }
  const archive = (t: { workspaceId: string; owner: Actor }) =>
    send('post', t.owner, `/api/workspaces/${t.workspaceId}/archive`)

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
      await pool.query('DELETE FROM memberships WHERE workspace_id = ANY($1)', [ids])
      await pool.query('DELETE FROM workspaces WHERE id = ANY($1)', [ids])
    }
    await pool.query('DELETE FROM users WHERE email LIKE $1', [`%${SUFFIX}`])
  })

  afterAll(async () => {
    await pool.end()
  })

  it('chưa đăng nhập: các route thành viên trả 401', async () => {
    for (const res of [
      await request(app).get(`/api/workspaces/${UNKNOWN_ID}/members`),
      await request(app).patch(`/api/workspaces/${UNKNOWN_ID}/members/${UNKNOWN_ID}/role`).set(writeHeaders).send({ role: 'member' }),
      await request(app).delete(`/api/workspaces/${UNKNOWN_ID}/members/${UNKNOWN_ID}`).set(writeHeaders).send({}),
      await request(app).post(`/api/workspaces/${UNKNOWN_ID}/leave`).set(writeHeaders).send({}),
      await request(app).post(`/api/workspaces/${UNKNOWN_ID}/transfer-owner`).set(writeHeaders).send({ userId: UNKNOWN_ID }),
    ]) {
      expect(res.status).toBe(401)
      expect(res.body.error.code).toBe('AUTH_REQUIRED')
    }
  })

  describe('GET members', () => {
    it('mọi vai trò (kể cả viewer) xem được; thứ tự theo ngày tham gia; chỉ có id/email/role/joinedAt', async () => {
      const t = await team({ admin: true, member: true, viewer: true })
      const res = await get(t.viewer, `/api/workspaces/${t.workspaceId}/members`)

      expect(res.status).toBe(200)
      expect(res.body.meta).toEqual({ page: 1, limit: 20, total: 4, totalPages: 1 })
      expect(res.body.data[0]).toEqual({
        workspaceId: t.workspaceId,
        user: { id: t.owner.id, email: t.owner.email },
        role: 'owner',
        joinedAt: expect.any(String),
      })
      expect(res.body.data.map((m: { role: string }) => m.role)).toEqual(['owner', 'admin', 'member', 'viewer'])
      expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|password_hash|scrypt/)
    })

    it('người ngoài nhóm nhận 404 giống hệt nhóm không tồn tại', async () => {
      const t = await team()
      const outsider = await actor('ngoai')
      const real = await get(outsider, `/api/workspaces/${t.workspaceId}/members`)
      const fake = await get(outsider, `/api/workspaces/${UNKNOWN_ID}/members`)
      expect(real.status).toBe(404)
      expect(real.body.error.code).toBe('NOT_FOUND')
      expect(real.body.error.message).toBe(fake.body.error.message)
    })

    it('lọc theo vai trò và phân trang', async () => {
      const t = await team({ admin: true, admin2: true, member: true })
      const admins = await get(t.owner, `/api/workspaces/${t.workspaceId}/members?role=admin`)
      expect(admins.body.meta.total).toBe(2)
      expect(admins.body.data.every((m: { role: string }) => m.role === 'admin')).toBe(true)

      const page2 = await get(t.owner, `/api/workspaces/${t.workspaceId}/members?limit=2&page=2`)
      expect(page2.body.data).toHaveLength(2)
      expect(page2.body.meta).toEqual({ page: 2, limit: 2, total: 4, totalPages: 2 })
    })

    it('role lạ hoặc tham số thừa: 400 với đường dẫn có tiền tố query.', async () => {
      const t = await team()
      const bad = await get(t.owner, `/api/workspaces/${t.workspaceId}/members?role=boss`)
      expect(bad.status).toBe(400)
      expect(bad.body.error.fields[0].path).toBe('query.role')
      const extra = await get(t.owner, `/api/workspaces/${t.workspaceId}/members?foo=1`)
      expect(extra.status).toBe(400)
    })

    it('nhóm đã lưu trữ vẫn xem được thành viên', async () => {
      const t = await team({ member: true })
      await archive(t)
      const res = await get(t.member, `/api/workspaces/${t.workspaceId}/members`)
      expect(res.status).toBe(200)
      expect(res.body.meta.total).toBe(2)
    })
  })

  describe('PATCH đổi vai trò', () => {
    const patch = (t: { workspaceId: string }, who: Actor, target: Actor, role: unknown) =>
      send('patch', who, `/api/workspaces/${t.workspaceId}/members/${target.id}/role`, { role })

    it('owner nâng member lên admin và hạ admin xuống viewer; trả Member đầy đủ', async () => {
      const t = await team({ admin: true, member: true })
      const up = await patch(t, t.owner, t.member, 'admin')
      expect(up.status).toBe(200)
      expect(up.body.data).toMatchObject({ user: { id: t.member.id }, role: 'admin' })
      expect(await roleOf(t.workspaceId, t.member)).toBe('admin')

      const down = await patch(t, t.owner, t.admin, 'viewer')
      expect(down.status).toBe(200)
      expect(await roleOf(t.workspaceId, t.admin)).toBe('viewer')
    })

    it('admin đổi member ↔ viewer được', async () => {
      const t = await team({ admin: true, member: true, viewer: true })
      expect((await patch(t, t.admin, t.member, 'viewer')).status).toBe(200)
      expect((await patch(t, t.admin, t.viewer, 'member')).status).toBe(200)
      expect(await roleOf(t.workspaceId, t.member)).toBe('viewer')
      expect(await roleOf(t.workspaceId, t.viewer)).toBe('member')
    })

    it('admin không được tạo thêm admin, không đổi admin khác, không tự đổi mình', async () => {
      const t = await team({ admin: true, admin2: true, member: true })
      for (const res of [
        await patch(t, t.admin, t.member, 'admin'),
        await patch(t, t.admin, t.admin2, 'member'),
        await patch(t, t.admin, t.admin, 'viewer'),
      ]) {
        expect(res.status).toBe(403)
        expect(res.body.error.code).toBe('FORBIDDEN')
      }
      expect(await roleOf(t.workspaceId, t.member)).toBe('member')
      expect(await roleOf(t.workspaceId, t.admin2)).toBe('admin')
      expect(await roleOf(t.workspaceId, t.admin)).toBe('admin')
    })

    it('member và viewer không được đổi vai trò ai (403, không đổi gì)', async () => {
      const t = await team({ member: true, viewer: true })
      expect((await patch(t, t.member, t.viewer, 'member')).status).toBe(403)
      expect((await patch(t, t.viewer, t.member, 'viewer')).status).toBe(403)
      expect(await roleOf(t.workspaceId, t.viewer)).toBe('viewer')
    })

    it('đổi vai trò của owner (kể cả owner tự hạ mình): 409 OWNER_TRANSFER_REQUIRED', async () => {
      const t = await team({ admin: true })
      const byAdmin = await patch(t, t.admin, t.owner, 'member')
      expect(byAdmin.status).toBe(409)
      expect(byAdmin.body.error.code).toBe('OWNER_TRANSFER_REQUIRED')
      const bySelf = await patch(t, t.owner, t.owner, 'admin')
      expect(bySelf.body.error.code).toBe('OWNER_TRANSFER_REQUIRED')
      expect(await roleOf(t.workspaceId, t.owner)).toBe('owner')
    })

    it('gán role owner bằng PATCH là VALIDATION_ERROR; body thừa field cũng bị từ chối', async () => {
      const t = await team({ member: true })
      const owner = await patch(t, t.owner, t.member, 'owner')
      expect(owner.status).toBe(400)
      expect(owner.body.error.code).toBe('VALIDATION_ERROR')
      const extra = await send('patch', t.owner, `/api/workspaces/${t.workspaceId}/members/${t.member.id}/role`, {
        role: 'admin',
        userId: t.owner.id,
      })
      expect(extra.status).toBe(400)
    })

    it('người ngoài nhóm nhận 404; target ngoài nhóm nhận 404 (sau khi actor đủ quyền)', async () => {
      const t = await team({ member: true })
      const outsider = await actor('ngoai')
      expect((await patch(t, outsider, t.member, 'viewer')).status).toBe(404)
      expect((await patch(t, t.owner, outsider, 'viewer')).status).toBe(404)
      // Member không đủ quyền thì KHÔNG được biết target có trong nhóm hay không: vẫn là 403.
      expect((await patch(t, t.member, outsider, 'viewer')).status).toBe(403)
    })

    it('gửi đúng vai trò hiện tại: 200 và không đổi joinedAt', async () => {
      const t = await team({ member: true })
      const before = await get(t.owner, `/api/workspaces/${t.workspaceId}/members`)
      const res = await patch(t, t.owner, t.member, 'member')
      expect(res.status).toBe(200)
      const after = await get(t.owner, `/api/workspaces/${t.workspaceId}/members`)
      expect(after.body.data).toEqual(before.body.data)
    })

    it('nhóm đã lưu trữ: 409 WORKSPACE_ARCHIVED và không đổi gì', async () => {
      const t = await team({ member: true })
      await archive(t)
      const res = await patch(t, t.owner, t.member, 'viewer')
      expect(res.status).toBe(409)
      expect(res.body.error.code).toBe('WORKSPACE_ARCHIVED')
      expect(await roleOf(t.workspaceId, t.member)).toBe('member')
    })
  })

  describe('DELETE gỡ thành viên', () => {
    const del = (t: { workspaceId: string }, who: Actor, target: Actor) =>
      send('delete', who, `/api/workspaces/${t.workspaceId}/members/${target.id}`)

    it('owner gỡ admin/member/viewer; người bị gỡ mất quyền truy cập ngay', async () => {
      const t = await team({ admin: true, member: true })
      expect((await del(t, t.owner, t.member)).status).toBe(204)
      expect(await roleOf(t.workspaceId, t.member)).toBeNull()
      expect((await get(t.member, `/api/workspaces/${t.workspaceId}`)).status).toBe(404)
      expect((await del(t, t.owner, t.admin)).status).toBe(204)
    })

    it('admin gỡ được viewer/member nhưng không gỡ được admin khác', async () => {
      const t = await team({ admin: true, admin2: true, viewer: true })
      expect((await del(t, t.admin, t.viewer)).status).toBe(204)
      const res = await del(t, t.admin, t.admin2)
      expect(res.status).toBe(403)
      expect(await roleOf(t.workspaceId, t.admin2)).toBe('admin')
    })

    it('tự gỡ chính mình qua DELETE: 409 USE_LEAVE_ENDPOINT, mọi vai trò', async () => {
      const t = await team({ admin: true, viewer: true })
      for (const who of [t.owner, t.admin, t.viewer]) {
        const res = await del(t, who, who)
        expect(res.status).toBe(409)
        expect(res.body.error.code).toBe('USE_LEAVE_ENDPOINT')
      }
    })

    it('gỡ owner: 409 OWNER_TRANSFER_REQUIRED; member/viewer không có quyền gỡ: 403', async () => {
      const t = await team({ admin: true, member: true, viewer: true })
      expect((await del(t, t.admin, t.owner)).body.error.code).toBe('OWNER_TRANSFER_REQUIRED')
      expect((await del(t, t.member, t.viewer)).status).toBe(403)
      expect(await roleOf(t.workspaceId, t.viewer)).toBe('viewer')
    })

    it('target ngoài nhóm: 404; người ngoài nhóm: 404; nhóm lưu trữ: 409', async () => {
      const t = await team({ member: true })
      const outsider = await actor('ngoai')
      expect((await del(t, t.owner, outsider)).status).toBe(404)
      expect((await del(t, outsider, t.member)).status).toBe(404)
      await archive(t)
      const res = await del(t, t.owner, t.member)
      expect(res.status).toBe(409)
      expect(res.body.error.code).toBe('WORKSPACE_ARCHIVED')
    })
  })

  describe('POST leave', () => {
    const leave = (t: { workspaceId: string }, who: Actor) => send('post', who, `/api/workspaces/${t.workspaceId}/leave`)

    it('member/admin/viewer tự rời: 204, mất quyền truy cập, nhóm vẫn còn', async () => {
      const t = await team({ admin: true, member: true, viewer: true })
      for (const who of [t.admin, t.member, t.viewer]) {
        expect((await leave(t, who)).status).toBe(204)
        expect((await get(who, `/api/workspaces/${t.workspaceId}`)).status).toBe(404)
      }
      const left = await get(t.owner, `/api/workspaces/${t.workspaceId}/members`)
      expect(left.body.meta.total).toBe(1)
    })

    it('owner không rời được: 409 OWNER_TRANSFER_REQUIRED, vẫn là owner', async () => {
      const t = await team()
      const res = await leave(t, t.owner)
      expect(res.status).toBe(409)
      expect(res.body.error.code).toBe('OWNER_TRANSFER_REQUIRED')
      expect(await roleOf(t.workspaceId, t.owner)).toBe('owner')
    })

    it('nhóm đã lưu trữ vẫn cho non-owner rời; người ngoài nhóm nhận 404', async () => {
      const t = await team({ member: true })
      await archive(t)
      expect((await leave(t, t.member)).status).toBe(204)
      const outsider = await actor('ngoai')
      expect((await leave(t, outsider)).status).toBe(404)
    })

    it('rời lần hai (đã không còn trong nhóm): 404, không lỗi hệ thống', async () => {
      const t = await team({ member: true })
      expect((await leave(t, t.member)).status).toBe(204)
      expect((await leave(t, t.member)).status).toBe(404)
    })
  })

  describe('POST transfer-owner', () => {
    const transfer = (t: { workspaceId: string }, who: Actor, target: Actor | string) =>
      send('post', who, `/api/workspaces/${t.workspaceId}/transfer-owner`, {
        userId: typeof target === 'string' ? target : target.id,
      })

    const ownersOf = async (workspaceId: string) => {
      const { rows } = await pool.query<{ user_id: string }>(
        `SELECT user_id FROM memberships WHERE workspace_id = $1 AND role = 'owner'`,
        [workspaceId],
      )
      return rows.map(row => row.user_id)
    }

    it('chuyển cho admin: người nhận thành owner, owner cũ thành admin, luôn đúng một owner', async () => {
      const t = await team({ admin: true })
      const res = await transfer(t, t.owner, t.admin)
      expect(res.status).toBe(200)
      expect(res.body.data.workspace).toMatchObject({ id: t.workspaceId, role: 'admin' })
      expect(res.body.data.owner).toMatchObject({ user: { id: t.admin.id }, role: 'owner' })
      expect(await ownersOf(t.workspaceId)).toEqual([t.admin.id])
      expect(await roleOf(t.workspaceId, t.owner)).toBe('admin')
    })

    it('viewer cũng nhận được quyền sở hữu', async () => {
      const t = await team({ viewer: true })
      expect((await transfer(t, t.owner, t.viewer)).status).toBe(200)
      expect(await ownersOf(t.workspaceId)).toEqual([t.viewer.id])
    })

    it('owner mới quản lý được; owner cũ (nay là admin) không còn quyền lưu trữ nhóm', async () => {
      const t = await team({ member: true })
      await transfer(t, t.owner, t.member)
      expect((await send('post', t.owner, `/api/workspaces/${t.workspaceId}/archive`)).status).toBe(403)
      expect((await send('post', t.member, `/api/workspaces/${t.workspaceId}/archive`)).status).toBe(200)
    })

    it('chuyển cho chính mình: 409 OWNER_UNCHANGED', async () => {
      const t = await team()
      const res = await transfer(t, t.owner, t.owner)
      expect(res.status).toBe(409)
      expect(res.body.error.code).toBe('OWNER_UNCHANGED')
    })

    it('chỉ owner mới chuyển được: admin/member nhận 403; người ngoài nhóm 404', async () => {
      const t = await team({ admin: true, member: true })
      expect((await transfer(t, t.admin, t.member)).status).toBe(403)
      expect((await transfer(t, t.member, t.admin)).status).toBe(403)
      const outsider = await actor('ngoai')
      expect((await transfer(t, outsider, t.admin)).status).toBe(404)
      expect(await ownersOf(t.workspaceId)).toEqual([t.owner.id])
    })

    it('target ngoài nhóm hoặc không tồn tại: 404 và vẫn giữ nguyên owner', async () => {
      const t = await team()
      const outsider = await actor('ngoai')
      expect((await transfer(t, t.owner, outsider)).status).toBe(404)
      expect((await transfer(t, t.owner, UNKNOWN_ID)).status).toBe(404)
      expect(await ownersOf(t.workspaceId)).toEqual([t.owner.id])
    })

    it('nhóm đã lưu trữ: 409 WORKSPACE_ARCHIVED', async () => {
      const t = await team({ admin: true })
      await archive(t)
      const res = await transfer(t, t.owner, t.admin)
      expect(res.status).toBe(409)
      expect(res.body.error.code).toBe('WORKSPACE_ARCHIVED')
    })

    it('userId sai định dạng hoặc thiếu: 400', async () => {
      const t = await team()
      expect((await transfer(t, t.owner, 'khong-phai-uuid')).status).toBe(400)
      expect((await send('post', t.owner, `/api/workspaces/${t.workspaceId}/transfer-owner`, {})).status).toBe(400)
    })

    it('hai yêu cầu chuyển đồng thời cho hai người khác nhau: chỉ một thành công, còn lại bị 403, vẫn đúng một owner', async () => {
      const t = await team({ admin: true, member: true })
      const [a, b] = await Promise.all([transfer(t, t.owner, t.admin), transfer(t, t.owner, t.member)])
      expect([a.status, b.status].sort()).toEqual([200, 403])
      expect(await ownersOf(t.workspaceId)).toHaveLength(1)
    })

    it('đang chuyển owner cho X thì X rời nhóm cùng lúc: kết quả nhất quán, không bao giờ mất owner', async () => {
      const t = await team({ member: true })
      await Promise.all([
        transfer(t, t.owner, t.member),
        send('post', t.member, `/api/workspaces/${t.workspaceId}/leave`),
      ])
      expect(await ownersOf(t.workspaceId)).toHaveLength(1)
    })
  })
})
