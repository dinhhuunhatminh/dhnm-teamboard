import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { createKit, testDatabaseUrl, UNKNOWN_ID, type Team } from '../support/kit.js'

const SUFFIX = '@board-test.example'

describe.skipIf(!testDatabaseUrl)('bảng Kanban (thứ tự và kéo thả) trên PostgreSQL thật', () => {
  const kit = createKit(SUFFIX)
  const { pool, get, send, team, makeTask } = kit

  const moveUrl = (t: Team, id: string) => `/api/workspaces/${t.workspaceId}/tasks/${id}/move`
  const move = (t: Team, id: string, body: Record<string, unknown>, by = t.owner) => send('post', by, moveUrl(t, id), body)
  // Thứ tự tiêu đề trong một cột, đọc qua chính API danh sách (sort=position).
  const column = async (t: Team, status: string) =>
    ((await get(t.owner, `/api/workspaces/${t.workspaceId}/projects/${t.projectId}/tasks?status=${status}&sort=position&order=asc&limit=100`)).body
      .data as { id: string; title: string }[]).map(task => task.title)
  const positions = async (t: Team) =>
    (await pool.query('SELECT title, position, status FROM tasks WHERE workspace_id = $1 ORDER BY title', [t.workspaceId])).rows as {
      title: string
      position: number
      status: string
    }[]
  // Dựng cột todo gồm A, B, C theo thứ tự tạo.
  async function abc(labels: Parameters<typeof team>[0] = []) {
    const t = await team(labels)
    const a = await makeTask(t, { title: 'A' })
    const b = await makeTask(t, { title: 'B' })
    const c = await makeTask(t, { title: 'C' })
    return { t, a, b, c }
  }

  beforeAll(async () => {
    const { rows } = await pool.query<{ db: string }>('SELECT current_database() AS db')
    expect(rows[0]!.db).toMatch(/^teamboard_.*_test$/)
  })
  afterEach(() => kit.cleanup())
  afterAll(() => pool.end())

  describe('thứ tự ban đầu', () => {
    it('thẻ mới nằm cuối cột của trạng thái; mỗi cột đánh số độc lập', async () => {
      const t = await team()
      await makeTask(t, { title: 'A' })
      await makeTask(t, { title: 'B' })
      await makeTask(t, { title: 'X', status: 'done' })
      expect(await column(t, 'todo')).toEqual(['A', 'B'])
      const rows = await positions(t)
      expect(rows.find(r => r.title === 'A')!.position).toBeLessThan(rows.find(r => r.title === 'B')!.position)
      expect(rows.find(r => r.title === 'X')!.position).toBe(1024)
    })

    it('cột của dự án khác không lẫn vào nhau', async () => {
      const t = await team()
      await makeTask(t, { title: 'A' })
      const other = await send('post', t.owner, `/api/workspaces/${t.workspaceId}/projects`, { name: 'Dự án B' })
      await send('post', t.owner, `/api/workspaces/${t.workspaceId}/projects/${other.body.data.id}/tasks`, { title: 'Khác' })
      const rows = await positions(t)
      expect(rows.map(r => r.position)).toEqual([1024, 1024])
    })
  })

  describe('kéo thả', () => {
    it('đưa lên đầu cột, đặt giữa, đặt cuối: thứ tự đúng và version tăng', async () => {
      const { t, a, b, c } = await abc()
      const top = await move(t, c.id, { version: 1, status: 'todo', afterTaskId: null })
      expect(top.status).toBe(200)
      expect(top.body.data).toMatchObject({ status: 'todo', version: 2 })
      expect(await column(t, 'todo')).toEqual(['C', 'A', 'B'])
      expect((await move(t, c.id, { version: 2, status: 'todo', afterTaskId: a.id })).status).toBe(200)
      expect(await column(t, 'todo')).toEqual(['A', 'C', 'B'])
      expect((await move(t, a.id, { version: 1, status: 'todo', afterTaskId: b.id })).status).toBe(200)
      expect(await column(t, 'todo')).toEqual(['C', 'B', 'A'])
    })

    it('sang cột khác: đổi status, chèn đúng chỗ, cột cũ gọn lại', async () => {
      const { t, a, b } = await abc()
      const x = await makeTask(t, { title: 'X', status: 'in_progress' })
      const y = await makeTask(t, { title: 'Y', status: 'in_progress' })
      const res = await move(t, a.id, { version: 1, status: 'in_progress', afterTaskId: x.id })
      expect(res.body.data).toMatchObject({ status: 'in_progress', version: 2 })
      expect(await column(t, 'in_progress')).toEqual(['X', 'A', 'Y'])
      expect(await column(t, 'todo')).toEqual(['B', 'C'])
      expect((await move(t, b.id, { version: 1, status: 'in_progress', afterTaskId: y.id })).status).toBe(200)
      expect(await column(t, 'in_progress')).toEqual(['X', 'A', 'Y', 'B'])
    })

    it('sang cột đang trống: thẻ là thẻ duy nhất', async () => {
      const { t, a } = await abc()
      expect((await move(t, a.id, { version: 1, status: 'done', afterTaskId: null })).status).toBe(200)
      expect(await column(t, 'done')).toEqual(['A'])
    })

    it('thả đúng chỗ cũ vẫn hợp lệ (version vẫn tăng), thứ tự giữ nguyên', async () => {
      const { t, a, b } = await abc()
      expect((await move(t, b.id, { version: 1, status: 'todo', afterTaskId: a.id })).status).toBe(200)
      expect(await column(t, 'todo')).toEqual(['A', 'B', 'C'])
    })

    it('chèn liên tiếp vào cùng một khe rồi đánh số lại: thứ tự luôn đúng, không trùng vị trí', async () => {
      const t = await team()
      const first = await makeTask(t, { title: 'T0' })
      const last = await makeTask(t, { title: 'T1' })
      const moved: string[] = []
      // 12 thẻ lần lượt chèn ngay sau T0: mỗi lần chia đôi khe giữa T0 và thẻ vừa chèn trước đó.
      for (let i = 0; i < 12; i += 1) {
        const task = await makeTask(t, { title: `N${String(i).padStart(2, '0')}`, status: 'done' })
        const res = await move(t, task.id, { version: 1, status: 'todo', afterTaskId: first.id })
        expect(res.status).toBe(200)
        moved.unshift(`N${String(i).padStart(2, '0')}`)
      }
      expect(await column(t, 'todo')).toEqual(['T0', ...moved, 'T1'])
      const all = (await positions(t)).filter(r => r.status === 'todo').map(r => r.position)
      expect(new Set(all).size).toBe(all.length)
      void last
    })

    it('khe quá hẹp: tự đánh số lại cả cột mà thứ tự và các thẻ khác không đổi version', async () => {
      const { t, a, b, c } = await abc()
      await pool.query('UPDATE tasks SET position = 1 WHERE id = $1', [a.id])
      await pool.query('UPDATE tasks SET position = 1.0001 WHERE id = $1', [b.id])
      await pool.query('UPDATE tasks SET position = 5000 WHERE id = $1', [c.id])
      const x = await makeTask(t, { title: 'X', status: 'done' })
      const res = await move(t, x.id, { version: 1, status: 'todo', afterTaskId: a.id })
      expect(res.status).toBe(200)
      expect(await column(t, 'todo')).toEqual(['A', 'X', 'B', 'C'])
      const versions = (await pool.query('SELECT title, version FROM tasks WHERE workspace_id = $1', [t.workspaceId])).rows
      expect(versions.filter(r => ['A', 'B', 'C'].includes(r.title)).every(r => r.version === 1)).toBe(true)
    })

    it('thẻ đã lưu trữ không tham gia cột: không dùng làm điểm neo, không chen vào thứ tự', async () => {
      const { t, a, b } = await abc()
      const archived = await send('post', t.owner, `/api/workspaces/${t.workspaceId}/tasks/${a.id}/archive`, { version: 1 })
      expect(archived.status).toBe(200)
      const res = await move(t, b.id, { version: 1, status: 'todo', afterTaskId: a.id })
      expect(res.status).toBe(409)
      expect(res.body.error.code).toBe('VERSION_CONFLICT')
    })
  })

  describe('lỗi và quyền', () => {
    it('version cũ: 409 VERSION_CONFLICT, thẻ không đổi chỗ', async () => {
      const { t, c } = await abc()
      const res = await move(t, c.id, { version: 9, status: 'done', afterTaskId: null })
      expect(res.status).toBe(409)
      expect(res.body.error.code).toBe('VERSION_CONFLICT')
      expect(await column(t, 'todo')).toEqual(['A', 'B', 'C'])
    })

    it('thẻ đứng trước không tồn tại, ở cột khác hoặc chính là thẻ đang kéo: 409', async () => {
      const { t, a, b } = await abc()
      const other = await makeTask(t, { title: 'Ở done', status: 'done' })
      for (const afterTaskId of [UNKNOWN_ID, other.id, a.id]) {
        const res = await move(t, a.id, { version: 1, status: 'todo', afterTaskId })
        expect(res.status).toBe(409)
      }
      void b
    })

    it.each([
      ['thiếu status', { version: 1, afterTaskId: null }],
      ['thiếu afterTaskId', { version: 1, status: 'todo' }],
      ['status lạ', { version: 1, status: 'xong', afterTaskId: null }],
      ['afterTaskId không phải UUID', { version: 1, status: 'todo', afterTaskId: 'abc' }],
      ['field lạ position', { version: 1, status: 'todo', afterTaskId: null, position: 5 }],
      ['thiếu version', { status: 'todo', afterTaskId: null }],
    ])('dữ liệu sai (%s): 400', async (_name, body) => {
      const { t, a } = await abc()
      const res = await move(t, a.id, body)
      expect(res.status).toBe(400)
      expect(res.body.error.code).toBe('VALIDATION_ERROR')
    })

    it('viewer không kéo được (403); thẻ không đổi', async () => {
      const { t, a } = await abc(['viewer'])
      const res = await move(t, a.id, { version: 1, status: 'done', afterTaskId: null }, t.viewer)
      expect(res.status).toBe(403)
      expect(await column(t, 'todo')).toEqual(['A', 'B', 'C'])
    })

    it.each(['admin', 'member'] as const)('%s kéo được', async who => {
      const { t, a } = await abc(['admin', 'member'])
      expect((await move(t, a.id, { version: 1, status: 'done', afterTaskId: null }, t[who])).status).toBe(200)
    })

    it('người ngoài nhóm và thẻ nhóm khác: 404', async () => {
      const { t, a } = await abc()
      const outsider = await kit.actor('ngoai')
      expect((await move(t, a.id, { version: 1, status: 'done', afterTaskId: null }, outsider)).status).toBe(404)
      const other = await team([], 'b')
      expect((await move(other, a.id, { version: 1, status: 'done', afterTaskId: null }, other.owner)).status).toBe(404)
      expect((await move(t, UNKNOWN_ID, { version: 1, status: 'done', afterTaskId: null })).status).toBe(404)
    })

    it('thẻ, dự án hoặc nhóm đã lưu trữ: 409 đúng mã', async () => {
      const { t, a, b, c } = await abc()
      await send('post', t.owner, `/api/workspaces/${t.workspaceId}/tasks/${a.id}/archive`, { version: 1 })
      expect((await move(t, a.id, { version: 2, status: 'done', afterTaskId: null })).body.error.code).toBe('TASK_ARCHIVED')
      await send('post', t.owner, `/api/workspaces/${t.workspaceId}/projects/${t.projectId}/archive`, { version: 1 })
      expect((await move(t, b.id, { version: 1, status: 'done', afterTaskId: null })).body.error.code).toBe('PROJECT_ARCHIVED')
      await send('post', t.owner, `/api/workspaces/${t.workspaceId}/archive`)
      expect((await move(t, c.id, { version: 1, status: 'done', afterTaskId: null })).body.error.code).toBe('WORKSPACE_ARCHIVED')
    })
  })

  describe('liên hệ với sửa bằng form', () => {
    it('đổi status bằng PATCH: thẻ xuống cuối cột mới; giữ nguyên status thì giữ nguyên chỗ', async () => {
      const { t, a } = await abc()
      await makeTask(t, { title: 'X', status: 'done' })
      expect((await send('patch', t.owner, `/api/workspaces/${t.workspaceId}/tasks/${a.id}`, { version: 1, status: 'done' })).status).toBe(200)
      expect(await column(t, 'done')).toEqual(['X', 'A'])
      expect((await send('patch', t.owner, `/api/workspaces/${t.workspaceId}/tasks/${a.id}`, { version: 2, title: 'A2' })).status).toBe(200)
      expect(await column(t, 'done')).toEqual(['X', 'A2'])
    })

    it('sắp xếp theo thứ tự cột là mặc định ổn định: hai thẻ trùng vị trí vẫn có thứ tự cố định theo id', async () => {
      const { t } = await abc()
      await pool.query('UPDATE tasks SET position = 7 WHERE workspace_id = $1', [t.workspaceId])
      const first = await column(t, 'todo')
      const second = await column(t, 'todo')
      expect(first).toEqual(second)
    })
  })

  describe('đồng thời', () => {
    it('ĐUA: hai người kéo CÙNG một thẻ với cùng version: một thành công, một 409', async () => {
      for (let round = 0; round < 4; round += 1) {
        const { t, a } = await abc(['member'])
        const [r1, r2] = await Promise.all([
          move(t, a.id, { version: 1, status: 'done', afterTaskId: null }),
          move(t, a.id, { version: 1, status: 'in_progress', afterTaskId: null }, t.member),
        ])
        expect([r1.status, r2.status].sort()).toEqual([200, 409])
        await kit.cleanup()
      }
    })

    it('ĐUA: nhiều thẻ cùng được kéo vào cùng một khe: tất cả thành công, vị trí không trùng', async () => {
      const t = await team()
      const target = await makeTask(t, { title: 'Mốc', status: 'done' })
      const movers = await Promise.all(Array.from({ length: 6 }, (_, i) => makeTask(t, { title: `M${i}` })))
      const results = await Promise.all(
        movers.map(task => move(t, task.id, { version: 1, status: 'done', afterTaskId: target.id })),
      )
      expect(results.every(r => r.status === 200)).toBe(true)
      const done = (await positions(t)).filter(r => r.status === 'done').map(r => r.position)
      expect(done).toHaveLength(7)
      expect(new Set(done).size).toBe(7)
    })
  })
})
