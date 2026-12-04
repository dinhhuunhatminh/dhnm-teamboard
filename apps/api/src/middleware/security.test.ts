import express from 'express'
import request from 'supertest'
import { describe, expect, it, vi } from 'vitest'
import { createErrorHandler, notFoundHandler } from './error-handlers.js'
import { requestContext } from './request-context.js'
import { securityMiddleware } from './security.js'

const ORIGIN = 'https://app.example.com'
const EVIL = 'https://evil.example.com'

// App nhỏ gắn đúng chuỗi middleware thật của createApp, kèm vài route thử.
function buildApp(allowedOrigins: string[] = [ORIGIN]) {
  const businessCalls = vi.fn()
  const app = express()
  app.use(requestContext(() => {}))
  app.use('/api', securityMiddleware({ allowedOrigins }))
  app.get('/api/t/open', (_req, res) => {
    businessCalls()
    res.json({ data: { ok: true } })
  })
  app.post('/api/t/echo', (req, res) => {
    businessCalls()
    res.json({ data: req.body })
  })
  app.delete('/api/t/echo', (req, res) => {
    businessCalls()
    res.json({ data: req.body })
  })
  app.use('/api', notFoundHandler)
  app.use(createErrorHandler(() => {}))
  return { app, businessCalls }
}

const goodHeaders = { Origin: ORIGIN, 'X-TeamBoard-Client': 'web', 'Content-Type': 'application/json' }

describe('thao tác ghi: Origin', () => {
  it('thiếu Origin bị từ chối 403 ORIGIN_NOT_ALLOWED, nghiệp vụ không chạy', async () => {
    const { app, businessCalls } = buildApp()
    const res = await request(app)
      .post('/api/t/echo')
      .set('X-TeamBoard-Client', 'web')
      .set('Content-Type', 'application/json')
      .send({})

    expect(res.status).toBe(403)
    expect(res.body.error.code).toBe('ORIGIN_NOT_ALLOWED')
    expect(businessCalls).not.toHaveBeenCalled()
  })

  const badOrigins: Record<string, string> = {
    'Origin: null': 'null',
    'origin lạ': EVIL,
    'khác scheme (http thay vì https)': 'http://app.example.com',
    'khác cổng': 'https://app.example.com:8443',
    'thêm hậu tố vào tên miền': 'https://app.example.com.evil.com',
    'subdomain': 'https://sub.app.example.com',
    'khác chữ hoa/thường': 'https://APP.example.com',
    'có dấu / cuối': 'https://app.example.com/',
    'chuỗi rỗng': '',
  }

  for (const [name, origin] of Object.entries(badOrigins)) {
    it(`từ chối ${name}`, async () => {
      const { app, businessCalls } = buildApp()
      const res = await request(app)
        .post('/api/t/echo')
        .set({ ...goodHeaders, Origin: origin })
        .send({})

      expect(res.status).toBe(403)
      expect(res.body.error.code).toBe('ORIGIN_NOT_ALLOWED')
      expect(res.headers['access-control-allow-origin']).toBeUndefined()
      expect(businessCalls).not.toHaveBeenCalled()
    })
  }

  it('danh sách origin rỗng thì mọi thao tác ghi đều bị từ chối (mặc định an toàn)', async () => {
    const { app } = buildApp([])
    const res = await request(app).post('/api/t/echo').set(goodHeaders).send({})

    expect(res.status).toBe(403)
    expect(res.body.error.code).toBe('ORIGIN_NOT_ALLOWED')
  })

  it('PATCH/DELETE cũng bị kiểm như POST', async () => {
    const { app } = buildApp()
    const res = await request(app).delete('/api/t/echo').set({ ...goodHeaders, Origin: EVIL }).send({})

    expect(res.status).toBe(403)
  })
})

describe('thao tác ghi: marker và kiểu nội dung', () => {
  it('thiếu X-TeamBoard-Client bị 403 CLIENT_HEADER_REQUIRED', async () => {
    const { app } = buildApp()
    const res = await request(app).post('/api/t/echo').set('Origin', ORIGIN).set('Content-Type', 'application/json').send({})

    expect(res.status).toBe(403)
    expect(res.body.error.code).toBe('CLIENT_HEADER_REQUIRED')
  })

  it('X-TeamBoard-Client sai giá trị bị từ chối', async () => {
    const { app } = buildApp()
    const res = await request(app).post('/api/t/echo').set({ ...goodHeaders, 'X-TeamBoard-Client': 'mobile' }).send({})

    expect(res.status).toBe(403)
    expect(res.body.error.code).toBe('CLIENT_HEADER_REQUIRED')
  })

  const wrongTypes = ['application/x-www-form-urlencoded', 'text/plain', 'multipart/form-data; boundary=x', 'application/xml']
  for (const type of wrongTypes) {
    it(`Content-Type ${type} bị 415 UNSUPPORTED_MEDIA_TYPE`, async () => {
      const { app, businessCalls } = buildApp()
      const res = await request(app)
        .post('/api/t/echo')
        .set({ Origin: ORIGIN, 'X-TeamBoard-Client': 'web', 'Content-Type': type })
        .send('a=1')

      expect(res.status).toBe(415)
      expect(res.body.error.code).toBe('UNSUPPORTED_MEDIA_TYPE')
      expect(businessCalls).not.toHaveBeenCalled()
    })
  }

  it('thiếu Content-Type cũng bị 415, kể cả khi không có body', async () => {
    const { app } = buildApp()
    const res = await request(app).post('/api/t/echo').set({ Origin: ORIGIN, 'X-TeamBoard-Client': 'web' })

    expect(res.status).toBe(415)
  })

  it('form HTML từ trang lạ (cross-site) bị chặn ngay ở Origin', async () => {
    const { app, businessCalls } = buildApp()
    const res = await request(app)
      .post('/api/t/echo')
      .set({ Origin: EVIL, 'Content-Type': 'application/x-www-form-urlencoded' })
      .send('role=owner')

    expect(res.status).toBe(403)
    expect(businessCalls).not.toHaveBeenCalled()
  })

  it('request hợp lệ đi qua và nhận đúng body', async () => {
    const { app } = buildApp()
    const res = await request(app).post('/api/t/echo').set(goodHeaders).send({ ten: 'Nhóm Web' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ data: { ten: 'Nhóm Web' } })
  })

  it('chấp nhận application/json kèm charset', async () => {
    const { app } = buildApp()
    const res = await request(app)
      .post('/api/t/echo')
      .set({ ...goodHeaders, 'Content-Type': 'application/json; charset=utf-8' })
      .send('{"a":1}')

    expect(res.status).toBe(200)
    expect(res.body.data).toEqual({ a: 1 })
  })
})

describe('thao tác đọc (GET)', () => {
  it('không có Origin (cùng origin) vẫn được phục vụ, không cần marker', async () => {
    const { app } = buildApp()
    const res = await request(app).get('/api/t/open')

    expect(res.status).toBe(200)
  })

  it('Origin lạ bị 403 và không nhận header CORS', async () => {
    const { app, businessCalls } = buildApp()
    const res = await request(app).get('/api/t/open').set('Origin', EVIL)

    expect(res.status).toBe(403)
    expect(res.body.error.code).toBe('ORIGIN_NOT_ALLOWED')
    expect(res.headers['access-control-allow-origin']).toBeUndefined()
    expect(businessCalls).not.toHaveBeenCalled()
  })

  it('Origin hợp lệ được phục vụ kèm header CORS đúng origin, credentials và expose header', async () => {
    const { app } = buildApp()
    const res = await request(app).get('/api/t/open').set('Origin', ORIGIN)

    expect(res.status).toBe(200)
    expect(res.headers['access-control-allow-origin']).toBe(ORIGIN)
    expect(res.headers['access-control-allow-credentials']).toBe('true')
    expect(res.headers['access-control-expose-headers']).toContain('X-Request-Id')
    expect(res.headers['access-control-expose-headers']).toContain('Retry-After')
  })

  it('luôn có Vary: Origin, kể cả khi origin bị từ chối hoặc không gửi Origin', async () => {
    const { app } = buildApp()
    for (const origin of [ORIGIN, EVIL, undefined]) {
      const req = request(app).get('/api/t/open')
      const res = await (origin ? req.set('Origin', origin) : req)
      expect(res.headers.vary).toMatch(/Origin/i)
    }
  })

  it('header CORS không bao giờ là wildcard', async () => {
    const { app } = buildApp()
    const res = await request(app).get('/api/t/open').set('Origin', ORIGIN)

    expect(res.headers['access-control-allow-origin']).not.toBe('*')
  })
})

describe('preflight OPTIONS', () => {
  it('origin hợp lệ nhận 204 kèm chính sách CORS, nghiệp vụ không chạy, không đòi phiên/CSRF', async () => {
    const { app, businessCalls } = buildApp()
    const res = await request(app)
      .options('/api/t/echo')
      .set('Origin', ORIGIN)
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'content-type,x-teamboard-client,x-csrf-token')

    expect(res.status).toBe(204)
    expect(res.headers['access-control-allow-origin']).toBe(ORIGIN)
    expect(res.headers['access-control-allow-credentials']).toBe('true')
    expect(res.headers['access-control-allow-methods']).toBe('GET, POST, PATCH, DELETE, OPTIONS')
    expect(res.headers['access-control-allow-headers']).toBe('Content-Type, X-TeamBoard-Client, X-CSRF-Token')
    expect(res.headers['access-control-max-age']).toBe('600')
    expect(businessCalls).not.toHaveBeenCalled()
  })

  it('origin lạ nhận 403 và không có header CORS', async () => {
    const { app } = buildApp()
    const res = await request(app)
      .options('/api/t/echo')
      .set('Origin', EVIL)
      .set('Access-Control-Request-Method', 'POST')

    expect(res.status).toBe(403)
    expect(res.headers['access-control-allow-origin']).toBeUndefined()
    expect(res.headers['access-control-allow-methods']).toBeUndefined()
  })

  it('OPTIONS không có Origin cũng bị từ chối', async () => {
    const { app } = buildApp()
    const res = await request(app).options('/api/t/echo')

    expect(res.status).toBe(403)
  })
})

describe('body JSON', () => {
  const post = (app: express.Express) => request(app).post('/api/t/echo').set(goodHeaders)

  it('JSON hỏng trả 400 INVALID_JSON và không echo nội dung', async () => {
    const { app, businessCalls } = buildApp()
    const res = await post(app).send('{"matKhau": "BI_MAT_123", ')

    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('INVALID_JSON')
    expect(JSON.stringify(res.body)).not.toContain('BI_MAT_123')
    expect(businessCalls).not.toHaveBeenCalled()
  })

  it('body quá 100 KiB trả 413 BODY_TOO_LARGE', async () => {
    const { app } = buildApp()
    const res = await post(app).send(JSON.stringify({ x: 'a'.repeat(101 * 1024) }))

    expect(res.status).toBe(413)
    expect(res.body.error.code).toBe('BODY_TOO_LARGE')
  })

  it('body gần sát giới hạn (khoảng 99 KiB) vẫn được nhận', async () => {
    const { app } = buildApp()
    const res = await post(app).send(JSON.stringify({ x: 'a'.repeat(99 * 1024) }))

    expect(res.status).toBe(200)
  })

  const notObjects: Record<string, string> = {
    'mảng': '[1,2,3]',
    'mảng rỗng': '[]',
    'null': 'null',
    'số': '42',
    'chuỗi': '"abc"',
    'true': 'true',
  }
  for (const [name, body] of Object.entries(notObjects)) {
    it(`body là ${name} bị từ chối 400`, async () => {
      const { app, businessCalls } = buildApp()
      const res = await post(app).send(body)

      expect(res.status).toBe(400)
      expect(['INVALID_JSON', 'VALIDATION_ERROR']).toContain(res.body.error.code)
      expect(businessCalls).not.toHaveBeenCalled()
    })
  }

  it('mảng trả VALIDATION_ERROR kèm fields.path = body', async () => {
    const { app } = buildApp()
    const res = await post(app).send('[1]')

    expect(res.body.error.code).toBe('VALIDATION_ERROR')
    expect(res.body.error.fields).toEqual([{ path: 'body', message: 'Nội dung phải là một object JSON' }])
  })

  it('không có body với Content-Type JSON được coi như {} (thao tác không có dữ liệu như logout)', async () => {
    const { app } = buildApp()
    const res = await request(app).delete('/api/t/echo').set(goodHeaders)

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ data: {} })
  })

  for (const charset of ['iso-8859-1', 'khong-co-that']) {
    it(`charset ${charset} không được hỗ trợ trả 415`, async () => {
      const { app } = buildApp()
      const res = await request(app)
        .post('/api/t/echo')
        .set({ ...goodHeaders, 'Content-Type': `application/json; charset=${charset}` })
        .send('{}')

      expect(res.status).toBe(415)
      expect(res.body.error.code).toBe('UNSUPPORTED_MEDIA_TYPE')
    })
  }

  it('charset utf-32 bị đọc như UTF-8 nên thành JSON hỏng: 400 INVALID_JSON, không crash', async () => {
    const { app } = buildApp()
    const res = await request(app)
      .post('/api/t/echo')
      .set({ ...goodHeaders, 'Content-Type': 'application/json; charset=utf-32' })
      .send('{}')

    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('INVALID_JSON')
  })
})

describe('mọi lỗi bảo vệ đều theo định dạng chung của API', () => {
  it('có error.code, message tiếng Việt, requestId khớp header X-Request-Id', async () => {
    const { app } = buildApp()
    const res = await request(app).post('/api/t/echo').send({})

    expect(res.status).toBe(403)
    expect(res.headers['content-type']).toMatch(/application\/json/)
    expect(res.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/)
    expect(res.body.error.requestId).toBe(res.headers['x-request-id'])
    expect(typeof res.body.error.message).toBe('string')
    expect(res.headers['cache-control']).toBe('no-store')
  })
})
