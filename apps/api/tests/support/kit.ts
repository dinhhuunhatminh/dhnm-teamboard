import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import request from 'supertest'
import { createApp } from '../../src/app.js'
import { createDb } from '../../src/db/client.js'
import { createPool } from '../../src/db/pool.js'
import { createSession, createUser } from '../../src/modules/auth/auth.repository.js'
import { generateCsrfToken, generateSessionToken } from '../../src/security/tokens.js'

// Bộ dụng cụ dùng chung cho test tích hợp của các tính năng mở rộng (bình luận, bảng, thông báo...): app thật,
// PostgreSQL thật, người dùng và phiên tạo thẳng trong database, nhóm dựng qua API.
if (existsSync('.env')) process.loadEnvFile('.env')

export const testDatabaseUrl = process.env.TEST_DATABASE_URL
export const ORIGIN = 'https://app.example.com'
const COOKIE = 'teamboard_session_dev'
const writeHeaders = { Origin: ORIGIN, 'X-TeamBoard-Client': 'web', 'Content-Type': 'application/json' }
export const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000'

export type Actor = { id: string; email: string; token: string; csrf: string }
export type Label = 'admin' | 'member' | 'member2' | 'viewer'
const ROLE_OF: Record<Label, string> = { admin: 'admin', member: 'member', member2: 'member', viewer: 'viewer' }

export type Team = {
  workspaceId: string
  projectId: string
  owner: Actor
  admin: Actor
  member: Actor
  member2: Actor
  viewer: Actor
}

// Mọi email của một bộ test dùng chung một hậu tố để dọn đúng dữ liệu của chính nó.
export function createKit(suffix: string, cleanupTables: string[] = []) {
  const pool = createPool(testDatabaseUrl ?? 'postgres://invalid')
  const db = createDb(pool)
  // Thư mục tệp đính kèm riêng cho mỗi bộ test, xóa khi cleanup.
  const uploadDir = mkdtempSync(path.join(tmpdir(), 'teamboard-uploads-'))
  const app = createApp({
    pool,
    auth: { db, sessionCookie: { name: COOKIE, secure: false } },
    trustedFrontendOrigins: [ORIGIN],
    uploadDir,
    rateLimit: { generalPerMinute: 100_000, authPerMinute: 100_000 },
  })

  async function actor(label: string): Promise<Actor> {
    const email = `${label}${suffix}`
    const user = await createUser(db, { email, passwordHash: 'scrypt$demo$khong-phai-hash-that' })
    const { token, tokenHash } = generateSessionToken()
    const csrf = generateCsrfToken()
    await createSession(db, { userId: user.id, tokenHash, csrfToken: csrf })
    return { id: user.id, email, token, csrf }
  }

  const get = (who: Actor, path: string) => request(app).get(path).set('Cookie', `${COOKIE}=${who.token}`)
  const send = (method: 'post' | 'patch' | 'delete' | 'put', who: Actor, path: string, body: unknown = {}) =>
    request(app)[method](path)
      .set({ ...writeHeaders, Cookie: `${COOKIE}=${who.token}`, 'X-CSRF-Token': who.csrf })
      .send(body as object)

  // Dựng nhóm qua API (người tạo là owner), thêm thành viên bằng SQL, tạo sẵn một project.
  async function team(labels: Label[] = [], tag = ''): Promise<Team> {
    const owner = await actor(`chu${tag}`)
    const created = await send('post', owner, '/api/workspaces', { name: 'Nhóm thử' })
    if (created.status !== 201) throw new Error(`tạo nhóm lỗi ${created.status}`)
    const workspaceId = created.body.data.id as string
    const people: Record<string, Actor> = {}
    for (const label of labels) {
      const person = await actor(`${label}${tag}`)
      await pool.query('INSERT INTO memberships(workspace_id, user_id, role) VALUES ($1, $2, $3)', [
        workspaceId,
        person.id,
        ROLE_OF[label],
      ])
      people[label] = person
    }
    const project = await send('post', owner, `/api/workspaces/${workspaceId}/projects`, { name: 'Dự án A' })
    if (project.status !== 201) throw new Error(`tạo project lỗi ${project.status}`)
    return { workspaceId, projectId: project.body.data.id as string, owner, ...people } as Team
  }

  async function makeTask(t: Team, body: Record<string, unknown> = {}, by: Actor = t.owner) {
    const res = await send('post', by, `/api/workspaces/${t.workspaceId}/projects/${t.projectId}/tasks`, {
      title: 'Việc A',
      ...body,
    })
    if (res.status !== 201) throw new Error(`tạo task lỗi ${res.status}`)
    return res.body.data as { id: string; version: number }
  }

  // Xóa theo thứ tự khóa ngoại. cleanupTables là các bảng của tính năng đang test (có cột workspace_id), xóa trước.
  async function cleanup() {
    const { rows } = await pool.query<{ workspace_id: string }>(
      `SELECT DISTINCT m.workspace_id FROM memberships m JOIN users u ON u.id = m.user_id WHERE u.email LIKE $1`,
      [`%${suffix}`],
    )
    const ids = rows.map(r => r.workspace_id)
    if (ids.length > 0) {
      for (const table of cleanupTables) await pool.query(`DELETE FROM ${table} WHERE workspace_id = ANY($1)`, [ids])
      await pool.query('DELETE FROM task_comments WHERE task_id IN (SELECT id FROM tasks WHERE workspace_id = ANY($1))', [ids])
      await pool.query('DELETE FROM tasks WHERE workspace_id = ANY($1)', [ids])
      await pool.query('DELETE FROM projects WHERE workspace_id = ANY($1)', [ids])
      await pool.query('DELETE FROM memberships WHERE workspace_id = ANY($1)', [ids])
      await pool.query('DELETE FROM workspaces WHERE id = ANY($1)', [ids])
    }
    await pool.query('DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE email LIKE $1)', [`%${suffix}`])
    await pool.query('DELETE FROM users WHERE email LIKE $1', [`%${suffix}`])
  }

  const cleanupFiles = () => rmSync(uploadDir, { recursive: true, force: true })

  return { pool, db, app, uploadDir, cleanupFiles, actor, get, send, team, makeTask, cleanup }
}
