import { existsSync, readdirSync } from 'node:fs'
import path from 'node:path'
import request from 'supertest'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { createKit, ORIGIN, testDatabaseUrl, UNKNOWN_ID, type Actor, type Team } from '../support/kit.js'

const SUFFIX = '@attach-test.example'
const COOKIE = 'teamboard_session_dev'

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('phần còn lại')])
const PDF = Buffer.from('%PDF-1.4\nnội dung giả')
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from('jpeg giả')])
const GIF = Buffer.from('GIF89a-giả')
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.from([1, 2, 3, 4]), Buffer.from('WEBPVP8 ')])

describe.skipIf(!testDatabaseUrl)('tệp đính kèm trên PostgreSQL thật', () => {
  const kit = createKit(SUFFIX)
  const { pool, app, get, send, team, makeTask } = kit

  const base = (t: Team, taskId: string) => `/api/workspaces/${t.workspaceId}/tasks/${taskId}/attachments`

  // Tải lên đúng như trình duyệt: body nhị phân thô, Content-Type là loại tệp, tên tệp ở X-File-Name.
  const upload = (
    who: Actor,
    t: Team,
    taskId: string,
    data: Buffer,
    opts: { type?: string; name?: string; csrf?: string | null } = {},
  ) => {
    const req = request(app)
      .post(base(t, taskId))
      .set({
        Origin: ORIGIN,
        'X-TeamBoard-Client': 'web',
        Cookie: `${COOKIE}=${who.token}`,
        'Content-Type': opts.type ?? 'image/png',
        'X-File-Name': encodeURIComponent(opts.name ?? 'anh.png'),
      })
    if (opts.csrf !== null) req.set('X-CSRF-Token', opts.csrf ?? who.csrf)
    return req.send(data)
  }
  const ok = async (who: Actor, t: Team, taskId: string, data: Buffer = PNG, name = 'anh.png', type = 'image/png') => {
    const res = await upload(who, t, taskId, data, { name, type })
    expect(res.status).toBe(201)
    return res.body.data as { id: string }
  }
  const filesOnDisk = () => (existsSync(kit.uploadDir) ? readdirSync(kit.uploadDir) : [])

  beforeAll(async () => {
    const { rows } = await pool.query<{ db: string }>('SELECT current_database() AS db')
    expect(rows[0]!.db).toMatch(/^teamboard_.*_test$/)
  })
  afterEach(async () => {
    await kit.cleanup()
    kit.cleanupFiles()
  })
  afterAll(() => pool.end())

  describe('tải lên', () => {
    it.each(['owner', 'admin', 'member'] as const)('%s tải được: 201, có metadata, nội dung nằm trên đĩa', async who => {
      const t = await team(['admin', 'member'])
      const task = await makeTask(t)
      const by = who === 'owner' ? t.owner : t[who]
      const res = await upload(by, t, task.id, PNG, { name: 'báo cáo.png' })
      expect(res.status).toBe(201)
      expect(res.body.data).toMatchObject({
        taskId: task.id,
        fileName: 'báo cáo.png',
        contentType: 'image/png',
        sizeBytes: PNG.length,
        uploader: { id: by.id, email: by.email },
      })
      expect(filesOnDisk()).toEqual([res.body.data.id])
    })

    it('chấp nhận đủ 6 loại tệp cho phép (đúng chữ ký)', async () => {
      const t = await team()
      const task = await makeTask(t)
      const cases: Array<[Buffer<ArrayBufferLike>, string, string]> = [
        [PNG, 'image/png', 'a.png'],
        [JPG, 'image/jpeg', 'a.jpg'],
        [GIF, 'image/gif', 'a.gif'],
        [WEBP, 'image/webp', 'a.webp'],
        [PDF, 'application/pdf', 'a.pdf'],
        [Buffer.from('Xin chào, đây là văn bản'), 'text/plain; charset=utf-8', 'a.txt'],
      ]
      for (const [data, type, name] of cases) await ok(t.owner, t, task.id, data, name, type)
      expect(filesOnDisk()).toHaveLength(6)
    })

    it('viewer không tải lên được (403), không để lại tệp', async () => {
      const t = await team(['viewer'])
      const task = await makeTask(t)
      expect((await upload(t.viewer, t, task.id, PNG)).status).toBe(403)
      expect(filesOnDisk()).toHaveLength(0)
    })

    it('người ngoài nhóm và task không tồn tại đều là 404', async () => {
      const t = await team()
      const task = await makeTask(t)
      const stranger = await kit.actor('la')
      expect((await upload(stranger, t, task.id, PNG)).status).toBe(404)
      expect((await upload(t.owner, t, UNKNOWN_ID, PNG)).status).toBe(404)
    })

    it('cần đăng nhập và CSRF; thiếu một trong hai không ghi gì', async () => {
      const t = await team()
      const task = await makeTask(t)
      expect((await upload(t.owner, t, task.id, PNG, { csrf: null })).status).toBe(403)
      expect((await upload(t.owner, t, task.id, PNG, { csrf: 'sai' })).status).toBe(403)
      const anonymous = await request(app)
        .post(base(t, task.id))
        .set({ Origin: ORIGIN, 'X-TeamBoard-Client': 'web', 'Content-Type': 'image/png' })
        .send(PNG)
      expect(anonymous.status).toBe(401)
      expect(filesOnDisk()).toHaveLength(0)
    })

    it('Origin lạ hoặc thiếu marker bị chặn trước khi đọc body', async () => {
      const t = await team()
      const task = await makeTask(t)
      const evil = await request(app)
        .post(base(t, task.id))
        .set({ Origin: 'https://evil.example', 'X-TeamBoard-Client': 'web', Cookie: `${COOKIE}=${t.owner.token}`, 'X-CSRF-Token': t.owner.csrf, 'Content-Type': 'image/png' })
        .send(PNG)
      expect(evil.status).toBe(403)
      const noMarker = await request(app)
        .post(base(t, task.id))
        .set({ Origin: ORIGIN, Cookie: `${COOKIE}=${t.owner.token}`, 'X-CSRF-Token': t.owner.csrf, 'Content-Type': 'image/png' })
        .send(PNG)
      expect(noMarker.status).toBe(403)
      expect(filesOnDisk()).toHaveLength(0)
    })

    it.each([
      ['loại không cho phép (html)', Buffer.from('<script>alert(1)</script>'), 'text/html', 415, 'ATTACHMENT_TYPE_NOT_ALLOWED'],
      ['loại không cho phép (svg)', Buffer.from('<svg/>'), 'image/svg+xml', 415, 'ATTACHMENT_TYPE_NOT_ALLOWED'],
      ['không khai loại', Buffer.from('abc'), '', 415, 'ATTACHMENT_TYPE_NOT_ALLOWED'],
      ['khai PNG nhưng nội dung là HTML', Buffer.from('<html></html>'), 'image/png', 400, 'ATTACHMENT_INVALID'],
      ['khai PDF nhưng là PNG', PNG, 'application/pdf', 400, 'ATTACHMENT_INVALID'],
      ['khai văn bản nhưng có byte NUL', Buffer.from([0x61, 0x00, 0x62]), 'text/plain', 400, 'ATTACHMENT_INVALID'],
      ['khai văn bản nhưng không phải UTF-8', Buffer.from([0xff, 0xfe, 0xfd]), 'text/plain', 400, 'ATTACHMENT_INVALID'],
      ['tệp rỗng', Buffer.alloc(0), 'image/png', 400, 'ATTACHMENT_INVALID'],
    ])('từ chối %s', async (_label, data, type, status, code) => {
      const t = await team()
      const task = await makeTask(t)
      const res = await upload(t.owner, t, task.id, data, { type })
      expect(res.status).toBe(status)
      expect(res.body.error.code).toBe(code)
      expect(filesOnDisk()).toHaveLength(0)
    })

    it('tệp quá 5 MiB: 413 BODY_TOO_LARGE, không ghi gì; đúng 5 MiB thì được', async () => {
      const t = await team()
      const task = await makeTask(t)
      const header = Buffer.from('%PDF-')
      const big = Buffer.concat([header, Buffer.alloc(5 * 1024 * 1024 - header.length + 1, 0x61)])
      const res = await upload(t.owner, t, task.id, big, { type: 'application/pdf', name: 'lon.pdf' })
      expect(res.status).toBe(413)
      expect(res.body.error.code).toBe('BODY_TOO_LARGE')
      expect(filesOnDisk()).toHaveLength(0)
      const exact = Buffer.concat([header, Buffer.alloc(5 * 1024 * 1024 - header.length, 0x61)])
      expect((await upload(t.owner, t, task.id, exact, { type: 'application/pdf', name: 'vua.pdf' })).status).toBe(201)
    }, 30_000)

    it('làm sạch tên tệp: bỏ đường dẫn và ký tự nguy hiểm; tên rỗng thì từ chối', async () => {
      const t = await team()
      const task = await makeTask(t)
      const tricky = await upload(t.owner, t, task.id, PNG, { name: '../../etc/pass"wd<>.png' })
      expect(tricky.status).toBe(201)
      expect(tricky.body.data.fileName).toBe('passwd.png')
      const windows = await upload(t.owner, t, task.id, PNG, { name: 'C:\\Users\\a\\anh.png' })
      expect(windows.body.data.fileName).toBe('anh.png')
      const long = await upload(t.owner, t, task.id, PNG, { name: `${'a'.repeat(300)}.png` })
      expect(Array.from(long.body.data.fileName)).toHaveLength(200)
      expect(long.body.data.fileName.endsWith('.png')).toBe(true)
      expect((await upload(t.owner, t, task.id, PNG, { name: '' })).status).toBe(400)
      expect((await upload(t.owner, t, task.id, PNG, { name: '///' })).status).toBe(400)
      // Tên trên đĩa luôn là UUID, không liên quan tên người dùng đặt.
      for (const file of filesOnDisk()) expect(file).toMatch(/^[0-9a-f-]{36}$/)
    })

    it.each([
      ['hoa-don.bat', 'text/plain', Buffer.from('@echo off')],
      ['chay.exe', 'application/pdf', Buffer.from('%PDF-1.4')],
      ['khong-duoi', 'image/png', PNG],
    ])('đuôi tên không khớp loại tệp (%s khai là %s): 400, không lưu gì', async (name, type, data) => {
      const t = await team()
      const task = await makeTask(t)
      const res = await upload(t.owner, t, task.id, data, { name, type })
      expect(res.status).toBe(400)
      expect(res.body.error.code).toBe('ATTACHMENT_INVALID')
      expect(filesOnDisk()).toHaveLength(0)
    })

    it('tên chứa ký tự đảo chiều chữ bị loại bỏ; đuôi viết hoa vẫn được nhận', async () => {
      const t = await team()
      const task = await makeTask(t)
      const res = await upload(t.owner, t, task.id, PNG, { name: 'anh\u202Egnp.PNG' })
      expect(res.status).toBe(201)
      expect(res.body.data.fileName).toBe('anhgnp.PNG')
    })

    it('header tên tệp mã hóa sai không làm sập: coi như tên rỗng (400)', async () => {
      const t = await team()
      const task = await makeTask(t)
      const res = await request(app)
        .post(base(t, task.id))
        .set({ Origin: ORIGIN, 'X-TeamBoard-Client': 'web', Cookie: `${COOKIE}=${t.owner.token}`, 'X-CSRF-Token': t.owner.csrf, 'Content-Type': 'image/png', 'X-File-Name': '%E0%A4%A' })
        .send(PNG)
      expect(res.status).toBe(400)
    })

    it('tối đa 20 tệp mỗi công việc; xóa một tệp thì tải thêm được', async () => {
      const t = await team()
      const task = await makeTask(t)
      const ids: string[] = []
      for (let i = 0; i < 20; i += 1) ids.push((await ok(t.owner, t, task.id, PNG, `a${i}.png`)).id)
      const over = await upload(t.owner, t, task.id, PNG)
      expect(over.status).toBe(409)
      expect(over.body.error.code).toBe('ATTACHMENT_LIMIT_REACHED')
      expect(filesOnDisk()).toHaveLength(20)
      expect((await send('delete', t.owner, `${base(t, task.id)}/${ids[0]}`)).status).toBe(204)
      expect((await upload(t.owner, t, task.id, PNG)).status).toBe(201)
    }, 60_000)

    it('giới hạn 20 là theo từng công việc', async () => {
      const t = await team()
      const a = await makeTask(t)
      const b = await makeTask(t, { title: 'Việc B' })
      for (let i = 0; i < 20; i += 1) await ok(t.owner, t, a.id)
      expect((await upload(t.owner, t, b.id, PNG)).status).toBe(201)
    }, 60_000)

    it('20 yêu cầu song song: không bao giờ vượt 20 tệp', async () => {
      const t = await team()
      const task = await makeTask(t)
      for (let i = 0; i < 15; i += 1) await ok(t.owner, t, task.id)
      const results = await Promise.all(Array.from({ length: 10 }, () => upload(t.owner, t, task.id, PNG)))
      expect(results.filter(r => r.status === 201)).toHaveLength(5)
      expect(results.filter(r => r.status === 409)).toHaveLength(5)
      expect(filesOnDisk()).toHaveLength(20)
    }, 60_000)

    it('nhóm / dự án / công việc đã lưu trữ: 409 và không ghi tệp', async () => {
      const t = await team()
      const task = await makeTask(t)
      expect((await send('post', t.owner, `/api/workspaces/${t.workspaceId}/tasks/${task.id}/archive`, { version: 1 })).status).toBeLessThan(300)
      const res = await upload(t.owner, t, task.id, PNG)
      expect(res.status).toBe(409)
      expect(res.body.error.code).toBe('TASK_ARCHIVED')
      expect(filesOnDisk()).toHaveLength(0)
    })
  })

  describe('danh sách và tải xuống', () => {
    it('mọi thành viên (cả viewer) xem và tải được; người ngoài là 404', async () => {
      const t = await team(['viewer'])
      const task = await makeTask(t)
      const file = await ok(t.owner, t, task.id, PDF, 'tai-lieu.pdf', 'application/pdf')
      const list = await get(t.viewer, base(t, task.id))
      expect(list.status).toBe(200)
      expect(list.body.data).toHaveLength(1)
      expect(list.body.data[0]).toMatchObject({ id: file.id, fileName: 'tai-lieu.pdf', sizeBytes: PDF.length })
      const down = await get(t.viewer, `${base(t, task.id)}/${file.id}/download`).buffer(true).parse((res, cb) => {
        const chunks: Buffer[] = []
        res.on('data', (c: Buffer) => chunks.push(c))
        res.on('end', () => cb(null, Buffer.concat(chunks)))
      })
      expect(down.status).toBe(200)
      expect(Buffer.compare(down.body as Buffer, PDF)).toBe(0)
      const stranger = await kit.actor('la2')
      expect((await get(stranger, base(t, task.id))).status).toBe(404)
      expect((await get(stranger, `${base(t, task.id)}/${file.id}/download`)).status).toBe(404)
    })

    it('tải về luôn là attachment, nosniff, CSP sandbox, đúng loại và tên (kể cả tiếng Việt)', async () => {
      const t = await team()
      const task = await makeTask(t)
      const file = await ok(t.owner, t, task.id, PNG, 'Ảnh màn hình.png')
      const down = await get(t.owner, `${base(t, task.id)}/${file.id}/download`)
      expect(down.headers['content-type']).toContain('image/png')
      expect(down.headers['content-length']).toBe(String(PNG.length))
      expect(down.headers['x-content-type-options']).toBe('nosniff')
      expect(down.headers['content-security-policy']).toContain('sandbox')
      const disposition = down.headers['content-disposition'] as string
      expect(disposition.startsWith('attachment;')).toBe(true)
      expect(disposition).toContain("filename*=UTF-8''%E1%BA%A2nh%20m%C3%A0n%20h%C3%ACnh.png")
      expect(disposition).not.toMatch(/[^\x20-\x7e]/)
    })

    it('tệp của nhóm khác không tải được qua đường dẫn nhóm mình (404)', async () => {
      const a = await team([], 'a')
      const b = await team([], 'b')
      const taskA = await makeTask(a)
      const file = await ok(a.owner, a, taskA.id)
      const taskB = await makeTask(b)
      expect((await get(b.owner, `${base(b, taskB.id)}/${file.id}/download`)).status).toBe(404)
      expect((await get(b.owner, `/api/workspaces/${b.workspaceId}/tasks/${taskA.id}/attachments/${file.id}/download`)).status).toBe(404)
      expect((await get(a.owner, `${base(a, UNKNOWN_ID)}/${file.id}/download`)).status).toBe(404)
    })

    it('tệp mất trên đĩa: 404 gọn, không 500', async () => {
      const t = await team()
      const task = await makeTask(t)
      const file = await ok(t.owner, t, task.id)
      kit.cleanupFiles()
      expect((await get(t.owner, `${base(t, task.id)}/${file.id}/download`)).status).toBe(404)
    })

    it('mã tệp sai định dạng: 400; query lạ: 400', async () => {
      const t = await team()
      const task = await makeTask(t)
      expect((await get(t.owner, `${base(t, task.id)}/khong-phai-uuid/download`)).status).toBe(400)
      expect((await get(t.owner, `${base(t, task.id)}?x=1`)).status).toBe(400)
    })

    it('danh sách cũ trước, chỉ gồm tệp chưa xóa của đúng công việc', async () => {
      const t = await team()
      const a = await makeTask(t)
      const b = await makeTask(t, { title: 'B' })
      const first = await ok(t.owner, t, a.id, PNG, '1.png')
      const second = await ok(t.owner, t, a.id, PNG, '2.png')
      await ok(t.owner, t, b.id, PNG, 'khac.png')
      await send('delete', t.owner, `${base(t, a.id)}/${first.id}`)
      const list = await get(t.owner, base(t, a.id))
      expect(list.body.data.map((x: { id: string }) => x.id)).toEqual([second.id])
    })
  })

  describe('xóa', () => {
    it('người tải xóa được tệp của mình; owner/admin xóa được của người khác; member không xóa được của người khác', async () => {
      const t = await team(['admin', 'member', 'member2'])
      const task = await makeTask(t)
      const mine = await ok(t.member, t, task.id)
      expect((await send('delete', t.member2, `${base(t, task.id)}/${mine.id}`)).status).toBe(403)
      expect((await send('delete', t.member, `${base(t, task.id)}/${mine.id}`)).status).toBe(204)
      const second = await ok(t.member, t, task.id)
      expect((await send('delete', t.admin, `${base(t, task.id)}/${second.id}`)).status).toBe(204)
      const third = await ok(t.member, t, task.id)
      expect((await send('delete', t.owner, `${base(t, task.id)}/${third.id}`)).status).toBe(204)
      expect(filesOnDisk()).toHaveLength(0)
    })

    it('viewer không xóa được kể cả tệp từng tải lên khi còn là member', async () => {
      const t = await team(['viewer'])
      const task = await makeTask(t)
      const file = await ok(t.owner, t, task.id)
      expect((await send('delete', t.viewer, `${base(t, task.id)}/${file.id}`)).status).toBe(403)
      await pool.query('INSERT INTO task_attachments(id, task_id, uploader_id, file_name, content_type, size_bytes) VALUES (gen_random_uuid(), $1, $2, $3, $4, 1)', [task.id, t.viewer.id, 'cu.png', 'image/png'])
      const { rows } = await pool.query<{ id: string }>('SELECT id FROM task_attachments WHERE uploader_id = $1', [t.viewer.id])
      expect((await send('delete', t.viewer, `${base(t, task.id)}/${rows[0]!.id}`)).status).toBe(403)
    })

    it('xóa mềm: dòng còn (có deleted_at), nội dung bị xóa, tải lại là 404, xóa lần hai là 404', async () => {
      const t = await team()
      const task = await makeTask(t)
      const file = await ok(t.owner, t, task.id)
      expect((await send('delete', t.owner, `${base(t, task.id)}/${file.id}`)).status).toBe(204)
      const { rows } = await pool.query<{ deleted_at: Date | null }>('SELECT deleted_at FROM task_attachments WHERE id = $1', [file.id])
      expect(rows[0]!.deleted_at).not.toBeNull()
      expect(existsSync(path.join(kit.uploadDir, file.id))).toBe(false)
      expect((await get(t.owner, `${base(t, task.id)}/${file.id}/download`)).status).toBe(404)
      expect((await send('delete', t.owner, `${base(t, task.id)}/${file.id}`)).status).toBe(404)
    })

    it('công việc đã lưu trữ: không xóa tệp được (409)', async () => {
      const t = await team()
      const task = await makeTask(t)
      const file = await ok(t.owner, t, task.id)
      await send('post', t.owner, `/api/workspaces/${t.workspaceId}/tasks/${task.id}/archive`, { version: 1 })
      const res = await send('delete', t.owner, `${base(t, task.id)}/${file.id}`)
      expect(res.status).toBe(409)
      expect(res.body.error.code).toBe('TASK_ARCHIVED')
    })

    it('xóa không có CSRF bị chặn; body thừa bị từ chối', async () => {
      const t = await team()
      const task = await makeTask(t)
      const file = await ok(t.owner, t, task.id)
      const noCsrf = await request(app)
        .delete(`${base(t, task.id)}/${file.id}`)
        .set({ Origin: ORIGIN, 'X-TeamBoard-Client': 'web', Cookie: `${COOKIE}=${t.owner.token}`, 'Content-Type': 'application/json' })
        .send({})
      expect(noCsrf.status).toBe(403)
      expect((await send('delete', t.owner, `${base(t, task.id)}/${file.id}`, { x: 1 })).status).toBe(400)
    })
  })

  it('tải lên không dùng được để vượt kiểm tra JSON ở route khác: POST bình luận với Content-Type ảnh vẫn 415', async () => {
    const t = await team()
    const task = await makeTask(t)
    const res = await request(app)
      .post(`/api/workspaces/${t.workspaceId}/tasks/${task.id}/comments`)
      .set({ Origin: ORIGIN, 'X-TeamBoard-Client': 'web', Cookie: `${COOKIE}=${t.owner.token}`, 'X-CSRF-Token': t.owner.csrf, 'Content-Type': 'image/png' })
      .send(PNG)
    expect(res.status).toBe(415)
  })
})
