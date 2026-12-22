import { createHash } from 'node:crypto'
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

const SUFFIX = '@invitations-test.example'
const ORIGIN = 'https://app.example.com'
const COOKIE = 'teamboard_session_dev'
const writeHeaders = { Origin: ORIGIN, 'X-TeamBoard-Client': 'web', 'Content-Type': 'application/json' }
const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000'

type Actor = { id: string; email: string; token: string; csrf: string }
type Role = 'admin' | 'member' | 'viewer'

describe.skipIf(!testDatabaseUrl)('lời mời trên PostgreSQL thật', () => {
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
  const post = (who: Actor, path: string, body: unknown = {}) =>
    request(app)
      .post(path)
      .set({ ...writeHeaders, Cookie: `${COOKIE}=${who.token}`, 'X-CSRF-Token': who.csrf })
      .send(body as object)

  const emailOf = (label: string) => `${label}${SUFFIX}`

  // Nhóm do owner tạo qua API; admin/member khác thêm bằng SQL để không phụ thuộc chính luồng đang kiểm.
  async function team(extra: Partial<Record<'admin' | 'member', true>> = {}) {
    const owner = await actor('chu')
    const created = await post(owner, '/api/workspaces', { name: 'Nhóm mời' })
    expect(created.status).toBe(201)
    const workspaceId = created.body.data.id as string
    const people: Record<string, Actor> = {}
    for (const [label, role] of [
      ['admin', 'admin'],
      ['member', 'member'],
    ] as const) {
      if (!extra[label]) continue
      const person = await actor(label)
      await pool.query('INSERT INTO memberships(workspace_id, user_id, role) VALUES ($1, $2, $3)', [
        workspaceId,
        person.id,
        role,
      ])
      people[label] = person
    }
    return { workspaceId, owner, ...people } as { workspaceId: string; owner: Actor; admin: Actor; member: Actor }
  }

  const invite = (who: Actor, workspaceId: string, label: string, role: Role = 'member') =>
    post(who, `/api/workspaces/${workspaceId}/invitations`, { email: emailOf(label), role })
  const tokenOf = (res: { body: { data: { acceptUrl: string } } }) => res.body.data.acceptUrl.split('#token=')[1]!
  const accept = (who: Actor, token: string) => post(who, '/api/invitations/accept', { token })
  const revoke = (who: Actor, workspaceId: string, id: string) =>
    post(who, `/api/workspaces/${workspaceId}/invitations/${id}/revoke`)
  const membersOf = async (workspaceId: string) =>
    (
      await pool.query<{ email: string; role: string }>(
        'SELECT u.email, m.role FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.workspace_id = $1',
        [workspaceId],
      )
    ).rows
  const statusOf = async (invitationId: string) =>
    (await pool.query<{ status: string }>('SELECT status FROM invitations WHERE id = $1', [invitationId])).rows[0]
      ?.status
  const expire = (invitationId: string) =>
    pool.query(
      `UPDATE invitations SET created_at = now() - interval '8 days', expires_at = now() - interval '1 day' WHERE id = $1`,
      [invitationId],
    )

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
      await pool.query('DELETE FROM invitations WHERE workspace_id = ANY($1)', [ids])
      await pool.query('DELETE FROM memberships WHERE workspace_id = ANY($1)', [ids])
      await pool.query('DELETE FROM workspaces WHERE id = ANY($1)', [ids])
    }
    await pool.query('DELETE FROM users WHERE email LIKE $1', [`%${SUFFIX}`])
  })

  afterAll(async () => {
    await pool.end()
  })

  it('chưa đăng nhập: mọi route lời mời trả 401', async () => {
    for (const res of [
      await request(app).get(`/api/workspaces/${UNKNOWN_ID}/invitations`),
      await request(app)
        .post(`/api/workspaces/${UNKNOWN_ID}/invitations`)
        .set(writeHeaders)
        .send({ email: 'a@b.co', role: 'member' }),
      await request(app).post(`/api/workspaces/${UNKNOWN_ID}/invitations/${UNKNOWN_ID}/revoke`).set(writeHeaders).send({}),
      await request(app).post('/api/invitations/accept').set(writeHeaders).send({ token: 'x' }),
    ]) {
      expect(res.status).toBe(401)
      expect(res.body.error.code).toBe('AUTH_REQUIRED')
    }
  })

  describe('POST tạo lời mời', () => {
    it('owner tạo: 201, link ở origin cấu hình, token chỉ trong link, database chỉ có hash', async () => {
      const t = await team()
      const res = await invite(t.owner, t.workspaceId, 'lan', 'member')

      expect(res.status).toBe(201)
      const { invitation, acceptUrl } = res.body.data
      expect(acceptUrl).toMatch(new RegExp(`^${ORIGIN}/invitations/accept#token=[0-9a-f]{64}$`))
      expect(invitation).toMatchObject({
        workspaceId: t.workspaceId,
        email: emailOf('lan'),
        role: 'member',
        status: 'pending',
        invitedBy: { id: t.owner.id, email: t.owner.email },
        resolvedAt: null,
        acceptedBy: null,
        canAccept: true,
      })

      const token = tokenOf(res)
      const { rows } = await pool.query<{ token_hash: string }>('SELECT token_hash FROM invitations WHERE id = $1', [
        invitation.id,
      ])
      expect(rows[0]!.token_hash).toBe(createHash('sha256').update(token).digest('hex'))
      // Token gốc không xuất hiện ở bất kỳ cột nào, và không có trong DTO.
      const all = await pool.query('SELECT * FROM invitations WHERE id = $1', [invitation.id])
      expect(JSON.stringify(all.rows)).not.toContain(token)
      expect(JSON.stringify(invitation)).not.toMatch(/token/i)
    })

    it('hạn đúng 7 ngày kể từ lúc tạo', async () => {
      const t = await team()
      const res = await invite(t.owner, t.workspaceId, 'lan')
      const { createdAt, expiresAt } = res.body.data.invitation
      const days = (Date.parse(expiresAt) - Date.parse(createdAt)) / 86_400_000
      expect(days).toBeCloseTo(7, 3)
    })

    it('email được chuẩn hóa (chữ thường, bỏ khoảng trắng đầu/cuối)', async () => {
      const t = await team()
      const res = await post(t.owner, `/api/workspaces/${t.workspaceId}/invitations`, {
        email: `  LAN${SUFFIX.toUpperCase()}  `,
        role: 'viewer',
      })
      expect(res.status).toBe(201)
      expect(res.body.data.invitation.email).toBe(emailOf('lan'))
    })

    it('admin mời member/viewer được; mời admin bị 403; member không được mời; người ngoài nhóm 404', async () => {
      const t = await team({ admin: true, member: true })
      expect((await invite(t.admin, t.workspaceId, 'a1', 'member')).status).toBe(201)
      expect((await invite(t.admin, t.workspaceId, 'a2', 'viewer')).status).toBe(201)
      expect((await invite(t.admin, t.workspaceId, 'a3', 'admin')).status).toBe(403)
      expect((await invite(t.member, t.workspaceId, 'a4', 'viewer')).status).toBe(403)
      const outsider = await actor('ngoai')
      expect((await invite(outsider, t.workspaceId, 'a5', 'viewer')).status).toBe(404)
      expect((await invite(t.owner, t.workspaceId, 'a6', 'admin')).status).toBe(201)
    })

    it('dữ liệu sai: role owner, thiếu role, field thừa, email sai định dạng đều là 400', async () => {
      const t = await team()
      const path = `/api/workspaces/${t.workspaceId}/invitations`
      const owner = await post(t.owner, path, { email: emailOf('lan'), role: 'owner' })
      expect(owner.status).toBe(400)
      expect(owner.body.error.code).toBe('VALIDATION_ERROR')
      expect((await post(t.owner, path, { email: emailOf('lan') })).status).toBe(400)
      expect((await post(t.owner, path, { email: emailOf('lan'), role: 'member', invitedBy: t.owner.id })).status).toBe(
        400,
      )
      const bad = await post(t.owner, path, { email: 'khong-phai-email', role: 'member' })
      expect(bad.status).toBe(400)
      expect(bad.body.error.fields[0].path).toBe('email')
    })

    it('email đã là thành viên (kể cả viết khác hoa/thường): 409 ALREADY_MEMBER, không tạo lời mời', async () => {
      const t = await team({ member: true })
      const res = await post(t.owner, `/api/workspaces/${t.workspaceId}/invitations`, {
        email: t.member.email.toUpperCase(),
        role: 'viewer',
      })
      expect(res.status).toBe(409)
      expect(res.body.error.code).toBe('ALREADY_MEMBER')
      const { rows } = await pool.query('SELECT 1 FROM invitations WHERE workspace_id = $1', [t.workspaceId])
      expect(rows).toHaveLength(0)
    })

    it('nhóm đã lưu trữ: 409 WORKSPACE_ARCHIVED', async () => {
      const t = await team()
      await post(t.owner, `/api/workspaces/${t.workspaceId}/archive`)
      const res = await invite(t.owner, t.workspaceId, 'lan')
      expect(res.status).toBe(409)
      expect(res.body.error.code).toBe('WORKSPACE_ARCHIVED')
    })

    it('mời lại: lời mời cũ bị thu hồi, token cũ hết tác dụng, chỉ còn một lời mời đang chờ', async () => {
      const t = await team()
      const lan = await actor('lan')
      const first = await invite(t.owner, t.workspaceId, 'lan', 'member')
      const second = await invite(t.owner, t.workspaceId, 'lan', 'admin')

      expect(second.status).toBe(201)
      expect(tokenOf(second)).not.toBe(tokenOf(first))
      expect(second.body.data.invitation.id).not.toBe(first.body.data.invitation.id)
      expect(await statusOf(first.body.data.invitation.id)).toBe('revoked')
      expect(await statusOf(second.body.data.invitation.id)).toBe('pending')

      const old = await accept(lan, tokenOf(first))
      expect(old.status).toBe(400)
      expect(old.body.error.code).toBe('INVITATION_INVALID')
      const fresh = await accept(lan, tokenOf(second))
      expect(fresh.status).toBe(200)
      expect(fresh.body.data.membership.role).toBe('admin')
    })

    it('mời lại khi lời mời cũ đã quá hạn: bản cũ ghi expired (không phải revoked)', async () => {
      const t = await team()
      const first = await invite(t.owner, t.workspaceId, 'lan')
      await expire(first.body.data.invitation.id)
      const second = await invite(t.owner, t.workspaceId, 'lan')
      expect(second.status).toBe(201)
      expect(await statusOf(first.body.data.invitation.id)).toBe('expired')
    })

    it('admin không thay được lời mời admin bằng lời mời thấp hơn (403, lời mời cũ giữ nguyên); owner thì được', async () => {
      const t = await team({ admin: true })
      const adminInvite = await invite(t.owner, t.workspaceId, 'lan', 'admin')

      const denied = await invite(t.admin, t.workspaceId, 'lan', 'member')
      expect(denied.status).toBe(403)
      expect(await statusOf(adminInvite.body.data.invitation.id)).toBe('pending')
      const { rows } = await pool.query('SELECT 1 FROM invitations WHERE workspace_id = $1', [t.workspaceId])
      expect(rows).toHaveLength(1)

      expect((await invite(t.owner, t.workspaceId, 'lan', 'member')).status).toBe(201)
    })

    it('nhiều yêu cầu mời cùng một email đồng thời: không bao giờ có hai lời mời đang chờ', async () => {
      // Cùng một người gửi để kết quả xác định: nếu có admin chen vào, tùy thứ tự mà admin có thể bị 403 (đúng luật).
      const t = await team()
      const results = await Promise.all([
        invite(t.owner, t.workspaceId, 'lan', 'member'),
        invite(t.owner, t.workspaceId, 'lan', 'viewer'),
        invite(t.owner, t.workspaceId, 'lan', 'admin'),
      ])
      expect(results.every(res => res.status === 201)).toBe(true)
      const { rows } = await pool.query(`SELECT 1 FROM invitations WHERE workspace_id = $1 AND status = 'pending'`, [
        t.workspaceId,
      ])
      expect(rows).toHaveLength(1)
    })
  })

  describe('GET danh sách lời mời', () => {
    it('owner thấy mọi vai trò, mặc định chỉ lời mời đang chờ; không có token trong dữ liệu', async () => {
      const t = await team()
      await invite(t.owner, t.workspaceId, 'a1', 'admin')
      await invite(t.owner, t.workspaceId, 'a2', 'viewer')
      const res = await get(t.owner, `/api/workspaces/${t.workspaceId}/invitations`)

      expect(res.status).toBe(200)
      expect(res.body.meta).toEqual({ page: 1, limit: 20, total: 2, totalPages: 1 })
      expect(res.body.data.map((item: { email: string }) => item.email)).toEqual([emailOf('a2'), emailOf('a1')])
      expect(JSON.stringify(res.body)).not.toMatch(/token/i)
    })

    it('admin chỉ thấy lời mời member/viewer, và tổng số cũng theo phạm vi đó', async () => {
      const t = await team({ admin: true })
      await invite(t.owner, t.workspaceId, 'a1', 'admin')
      await invite(t.owner, t.workspaceId, 'a2', 'member')
      const res = await get(t.admin, `/api/workspaces/${t.workspaceId}/invitations`)
      expect(res.body.meta.total).toBe(1)
      expect(res.body.data[0].role).toBe('member')
    })

    it('member không được xem (403); người ngoài nhóm 404', async () => {
      const t = await team({ member: true })
      expect((await get(t.member, `/api/workspaces/${t.workspaceId}/invitations`)).status).toBe(403)
      const outsider = await actor('ngoai')
      expect((await get(outsider, `/api/workspaces/${t.workspaceId}/invitations`)).status).toBe(404)
    })

    it('lọc theo status; status lạ là 400; phân trang', async () => {
      const t = await team()
      const first = await invite(t.owner, t.workspaceId, 'a1')
      await invite(t.owner, t.workspaceId, 'a2')
      await revoke(t.owner, t.workspaceId, first.body.data.invitation.id)

      const base = `/api/workspaces/${t.workspaceId}/invitations`
      expect((await get(t.owner, `${base}?status=revoked`)).body.meta.total).toBe(1)
      expect((await get(t.owner, `${base}?status=all`)).body.meta.total).toBe(2)
      const paged = await get(t.owner, `${base}?status=all&limit=1&page=2`)
      expect(paged.body.data).toHaveLength(1)
      expect(paged.body.meta).toEqual({ page: 2, limit: 1, total: 2, totalPages: 2 })
      const bad = await get(t.owner, `${base}?status=la`)
      expect(bad.status).toBe(400)
      expect(bad.body.error.fields[0].path).toBe('query.status')
    })

    it('canAccept: false khi quá hạn (dù status vẫn pending), khi người mời đã rời nhóm, khi nhóm lưu trữ', async () => {
      const t = await team({ admin: true })
      const expired = await invite(t.owner, t.workspaceId, 'a1')
      await expire(expired.body.data.invitation.id)
      await invite(t.admin, t.workspaceId, 'a2')
      const base = `/api/workspaces/${t.workspaceId}/invitations?status=pending`
      type Item = { email: string; status: string; canAccept: boolean }

      let list = (await get(t.owner, base)).body.data as Item[]
      expect(list.find(item => item.email === emailOf('a1'))).toMatchObject({ status: 'pending', canAccept: false })
      expect(list.find(item => item.email === emailOf('a2'))!.canAccept).toBe(true)

      await pool.query('DELETE FROM memberships WHERE workspace_id = $1 AND user_id = $2', [t.workspaceId, t.admin.id])
      list = (await get(t.owner, base)).body.data as Item[]
      expect(list.find(item => item.email === emailOf('a2'))!.canAccept).toBe(false)

      await post(t.owner, `/api/workspaces/${t.workspaceId}/archive`)
      const archived = (await get(t.owner, base)).body.data as Item[]
      expect(archived.every(item => item.canAccept === false)).toBe(true)
    })
  })

  describe('POST thu hồi', () => {
    it('owner thu hồi: status revoked, có resolvedAt; token không dùng được nữa', async () => {
      const t = await team()
      const lan = await actor('lan')
      const created = await invite(t.owner, t.workspaceId, 'lan')

      const res = await revoke(t.owner, t.workspaceId, created.body.data.invitation.id)
      expect(res.status).toBe(200)
      expect(res.body.data).toMatchObject({ status: 'revoked', canAccept: false })
      expect(res.body.data.resolvedAt).toEqual(expect.any(String))
      expect((await accept(lan, tokenOf(created))).body.error.code).toBe('INVITATION_INVALID')
    })

    it('thu hồi lần hai: 200 và không đổi gì (resolvedAt giữ nguyên)', async () => {
      const t = await team()
      const created = await invite(t.owner, t.workspaceId, 'lan')
      const id = created.body.data.invitation.id
      const first = await revoke(t.owner, t.workspaceId, id)
      const second = await revoke(t.owner, t.workspaceId, id)
      expect(second.status).toBe(200)
      expect(second.body.data).toEqual(first.body.data)
    })

    it('lời mời đã quá hạn mà còn pending: thu hồi ghi expired', async () => {
      const t = await team()
      const created = await invite(t.owner, t.workspaceId, 'lan')
      await expire(created.body.data.invitation.id)
      const res = await revoke(t.owner, t.workspaceId, created.body.data.invitation.id)
      expect(res.status).toBe(200)
      expect(res.body.data.status).toBe('expired')
    })

    it('lời mời đã được nhận: 409 INVITATION_ALREADY_ACCEPTED, thành viên vẫn còn', async () => {
      const t = await team()
      const lan = await actor('lan')
      const created = await invite(t.owner, t.workspaceId, 'lan')
      await accept(lan, tokenOf(created))

      const res = await revoke(t.owner, t.workspaceId, created.body.data.invitation.id)
      expect(res.status).toBe(409)
      expect(res.body.error.code).toBe('INVITATION_ALREADY_ACCEPTED')
      expect((await membersOf(t.workspaceId)).some(row => row.email === lan.email)).toBe(true)
    })

    it('admin thu hồi lời mời member được, lời mời admin bị 403; member 403; người ngoài 404', async () => {
      const t = await team({ admin: true, member: true })
      const memberInvite = await invite(t.owner, t.workspaceId, 'a1', 'member')
      const adminInvite = await invite(t.owner, t.workspaceId, 'a2', 'admin')

      expect((await revoke(t.admin, t.workspaceId, adminInvite.body.data.invitation.id)).status).toBe(403)
      expect((await revoke(t.member, t.workspaceId, memberInvite.body.data.invitation.id)).status).toBe(403)
      const outsider = await actor('ngoai')
      expect((await revoke(outsider, t.workspaceId, memberInvite.body.data.invitation.id)).status).toBe(404)
      expect((await revoke(t.admin, t.workspaceId, memberInvite.body.data.invitation.id)).status).toBe(200)
      expect(await statusOf(adminInvite.body.data.invitation.id)).toBe('pending')
    })

    it('lời mời của nhóm khác hoặc không tồn tại: 404; nhóm lưu trữ: 409', async () => {
      const t = await team()
      const created = await invite(t.owner, t.workspaceId, 'lan')
      const otherOwner = await actor('chu2')
      const otherWs = (await post(otherOwner, '/api/workspaces', { name: 'Khác' })).body.data.id as string
      expect((await revoke(otherOwner, otherWs, created.body.data.invitation.id)).status).toBe(404)
      expect((await revoke(t.owner, t.workspaceId, UNKNOWN_ID)).status).toBe(404)

      await post(t.owner, `/api/workspaces/${t.workspaceId}/archive`)
      const res = await revoke(t.owner, t.workspaceId, created.body.data.invitation.id)
      expect(res.status).toBe(409)
      expect(res.body.error.code).toBe('WORKSPACE_ARCHIVED')
    })
  })

  describe('POST /api/invitations/accept', () => {
    it('đúng người, đúng token: thành viên với vai trò được mời; lời mời thành accepted; vào được nhóm', async () => {
      const t = await team()
      const created = await invite(t.owner, t.workspaceId, 'lan', 'viewer')
      const lan = await actor('lan')

      const res = await accept(lan, tokenOf(created))
      expect(res.status).toBe(200)
      expect(res.body.data.workspace).toMatchObject({ id: t.workspaceId, role: 'viewer' })
      expect(res.body.data.membership).toMatchObject({ user: { id: lan.id, email: lan.email }, role: 'viewer' })
      expect((await membersOf(t.workspaceId)).find(row => row.email === lan.email)?.role).toBe('viewer')
      expect(await statusOf(created.body.data.invitation.id)).toBe('accepted')
      expect((await get(lan, `/api/workspaces/${t.workspaceId}`)).status).toBe(200)

      const list = await get(t.owner, `/api/workspaces/${t.workspaceId}/invitations?status=accepted`)
      expect(list.body.data[0]).toMatchObject({ status: 'accepted', acceptedBy: { id: lan.id }, canAccept: false })
    })

    it('thiếu CSRF token: 403 và không có gì thay đổi', async () => {
      const t = await team()
      const created = await invite(t.owner, t.workspaceId, 'lan')
      const lan = await actor('lan')
      const res = await request(app)
        .post('/api/invitations/accept')
        .set({ ...writeHeaders, Cookie: `${COOKIE}=${lan.token}` })
        .send({ token: tokenOf(created) })
      expect(res.status).toBe(403)
      expect(await statusOf(created.body.data.invitation.id)).toBe('pending')
    })

    it('dùng lại token đã nhận: INVITATION_INVALID dù người đó đang là thành viên hay đã rời; không tạo thêm thành viên', async () => {
      const t = await team()
      const created = await invite(t.owner, t.workspaceId, 'lan')
      const lan = await actor('lan')
      await accept(lan, tokenOf(created))

      // Không giả thành "nhận thành công" lần hai (docs/API.md mục 9).
      const again = await accept(lan, tokenOf(created))
      expect(again.status).toBe(400)
      expect(again.body.error.code).toBe('INVITATION_INVALID')
      expect((await membersOf(t.workspaceId)).filter(row => row.email === lan.email)).toHaveLength(1)

      await pool.query('DELETE FROM memberships WHERE workspace_id = $1 AND user_id = $2', [t.workspaceId, lan.id])
      const third = await accept(lan, tokenOf(created))
      expect(third.status).toBe(400)
      expect(third.body.error.code).toBe('INVITATION_INVALID')
      expect((await membersOf(t.workspaceId)).some(row => row.email === lan.email)).toBe(false)
    })

    it('sai tài khoản (email không khớp): INVITATION_INVALID và lời mời vẫn còn chờ', async () => {
      const t = await team()
      const created = await invite(t.owner, t.workspaceId, 'lan')
      const stranger = await actor('la')
      const res = await accept(stranger, tokenOf(created))
      expect(res.status).toBe(400)
      expect(res.body.error.code).toBe('INVITATION_INVALID')
      expect(await statusOf(created.body.data.invitation.id)).toBe('pending')
    })

    it('token rác, không tồn tại, sai định dạng: cùng một lỗi, cùng một thông báo; body sai là 400', async () => {
      const lan = await actor('lan')
      const messages = new Set<string>()
      for (const token of ['', 'abc', 'g'.repeat(64), 'a'.repeat(64), '0'.repeat(63)]) {
        const res = await accept(lan, token)
        expect(res.status).toBe(400)
        expect(res.body.error.code).toBe('INVITATION_INVALID')
        messages.add(res.body.error.message)
      }
      expect(messages.size).toBe(1)
      expect((await post(lan, '/api/invitations/accept', {})).status).toBe(400)
      expect((await post(lan, '/api/invitations/accept', { token: 'a'.repeat(64), role: 'owner' })).status).toBe(400)
    })

    it('đã thu hồi hoặc quá hạn: INVITATION_INVALID', async () => {
      const t = await team()
      const lan = await actor('lan')
      const revoked = await invite(t.owner, t.workspaceId, 'lan')
      await revoke(t.owner, t.workspaceId, revoked.body.data.invitation.id)
      expect((await accept(lan, tokenOf(revoked))).body.error.code).toBe('INVITATION_INVALID')

      const expired = await invite(t.owner, t.workspaceId, 'lan')
      await expire(expired.body.data.invitation.id)
      const res = await accept(lan, tokenOf(expired))
      expect(res.body.error.code).toBe('INVITATION_INVALID')
      // Đường nhận chỉ từ chối, không ghi expired (MVP, docs/TRANSACTION.md mục 6).
      expect(await statusOf(expired.body.data.invitation.id)).toBe('pending')
    })

    it('người mời bị hạ quyền hoặc đã rời nhóm sau khi mời: INVITATION_INVALID', async () => {
      const t = await team({ admin: true })
      const lan = await actor('lan')
      const created = await invite(t.admin, t.workspaceId, 'lan', 'member')

      await pool.query(`UPDATE memberships SET role = 'viewer' WHERE workspace_id = $1 AND user_id = $2`, [
        t.workspaceId,
        t.admin.id,
      ])
      expect((await accept(lan, tokenOf(created))).body.error.code).toBe('INVITATION_INVALID')

      await pool.query('DELETE FROM memberships WHERE workspace_id = $1 AND user_id = $2', [t.workspaceId, t.admin.id])
      expect((await accept(lan, tokenOf(created))).body.error.code).toBe('INVITATION_INVALID')
      expect((await membersOf(t.workspaceId)).some(row => row.email === lan.email)).toBe(false)
    })

    it('nhóm đã lưu trữ: 409 WORKSPACE_ARCHIVED, lời mời vẫn còn chờ', async () => {
      const t = await team()
      const lan = await actor('lan')
      const created = await invite(t.owner, t.workspaceId, 'lan')
      await post(t.owner, `/api/workspaces/${t.workspaceId}/archive`)
      const res = await accept(lan, tokenOf(created))
      expect(res.status).toBe(409)
      expect(res.body.error.code).toBe('WORKSPACE_ARCHIVED')
      expect(await statusOf(created.body.data.invitation.id)).toBe('pending')
    })

    it('đã là thành viên (thêm bằng đường khác): 409 ALREADY_MEMBER, không đổi vai trò, không tiêu thụ lời mời', async () => {
      const t = await team()
      const lan = await actor('lan')
      const created = await invite(t.owner, t.workspaceId, 'lan', 'admin')
      await pool.query(`INSERT INTO memberships(workspace_id, user_id, role) VALUES ($1, $2, 'viewer')`, [
        t.workspaceId,
        lan.id,
      ])

      const res = await accept(lan, tokenOf(created))
      expect(res.status).toBe(409)
      expect(res.body.error.code).toBe('ALREADY_MEMBER')
      expect((await membersOf(t.workspaceId)).find(row => row.email === lan.email)?.role).toBe('viewer')
      expect(await statusOf(created.body.data.invitation.id)).toBe('pending')
    })

    it('vai trò admin trong lời mời của owner được áp dụng khi nhận', async () => {
      const t = await team()
      const lan = await actor('lan')
      const created = await invite(t.owner, t.workspaceId, 'lan', 'admin')
      const res = await accept(lan, tokenOf(created))
      expect(res.body.data.membership.role).toBe('admin')
      expect(res.body.data.workspace.role).toBe('admin')
    })

    it('ba lần nhận đồng thời cùng một token: đúng một lần thành công, chỉ một thành viên được tạo', async () => {
      const t = await team()
      const lan = await actor('lan')
      const created = await invite(t.owner, t.workspaceId, 'lan', 'member')
      const token = tokenOf(created)
      const results = await Promise.all([accept(lan, token), accept(lan, token), accept(lan, token)])

      expect(results.filter(res => res.status === 200)).toHaveLength(1)
      expect(results.filter(res => res.status !== 200).every(res => [400, 409].includes(res.status))).toBe(true)
      expect((await membersOf(t.workspaceId)).filter(row => row.email === lan.email)).toHaveLength(1)
    })

    it('nhận và thu hồi đồng thời: kết quả luôn nhất quán (hoặc là thành viên và thu hồi bị 409, hoặc không là thành viên)', async () => {
      const t = await team()
      const lan = await actor('lan')
      const created = await invite(t.owner, t.workspaceId, 'lan', 'member')
      const [acceptRes, revokeRes] = await Promise.all([
        accept(lan, tokenOf(created)),
        revoke(t.owner, t.workspaceId, created.body.data.invitation.id),
      ])

      const isMember = (await membersOf(t.workspaceId)).some(row => row.email === lan.email)
      if (acceptRes.status === 200) {
        expect(isMember).toBe(true)
        expect(revokeRes.status).toBe(409)
        expect(await statusOf(created.body.data.invitation.id)).toBe('accepted')
      } else {
        expect(isMember).toBe(false)
        expect(revokeRes.status).toBe(200)
        expect(await statusOf(created.body.data.invitation.id)).toBe('revoked')
      }
    })
  })
})
