import request from 'supertest'
import { describe, expect, it, vi } from 'vitest'
import { createApp } from './app.js'
import type { DbPool } from './db/pool.js'

const okPool = { query: vi.fn().mockResolvedValue({ rows: [{ '?column?': 1 }] }) } as unknown as DbPool
const failingPool = {
  query: vi.fn().mockRejectedValue(new Error('connect ECONNREFUSED 127.0.0.1:5433 password=SECRET')),
} as unknown as DbPool
const hangingPool = { query: vi.fn(() => new Promise(() => {})) } as unknown as DbPool

describe('GET /api/health/live', () => {
  it('trả 200 và không gọi database', async () => {
    const pool = { query: vi.fn() } as unknown as DbPool
    const res = await request(createApp({ pool })).get('/api/health/live')

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ data: { ok: true } })
    expect(pool.query).not.toHaveBeenCalled()
  })
})

describe('GET /api/health/ready', () => {
  it('trả 200 khi database trả lời', async () => {
    const res = await request(createApp({ pool: okPool })).get('/api/health/ready')

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ data: { ok: true } })
  })

  it('trả 503 TEMPORARILY_UNAVAILABLE khi database lỗi và không lộ chi tiết', async () => {
    const res = await request(createApp({ pool: failingPool })).get('/api/health/ready')

    expect(res.status).toBe(503)
    expect(res.body.error.code).toBe('TEMPORARILY_UNAVAILABLE')
    expect(JSON.stringify(res.body)).not.toMatch(/ECONNREFUSED|SECRET|5433/)
  })

  it('trả 503 khi database không trả lời trong thời hạn', async () => {
    const res = await request(createApp({ pool: hangingPool, readyTimeoutMs: 50 })).get('/api/health/ready')

    expect(res.status).toBe(503)
    expect(res.body.error.code).toBe('TEMPORARILY_UNAVAILABLE')
  })
})

describe('createApp gắn đúng các lớp bảo vệ', () => {
  const ORIGIN = 'https://app.example.com'
  const writeHeaders = { Origin: ORIGIN, 'X-TeamBoard-Client': 'web', 'Content-Type': 'application/json' }

  it('mặc định (không khai báo origin) từ chối mọi thao tác ghi', async () => {
    const res = await request(createApp({ pool: okPool })).post('/api/auth/login').set(writeHeaders).send({})

    expect(res.status).toBe(403)
    expect(res.body.error.code).toBe('ORIGIN_NOT_ALLOWED')
  })

  it('thao tác ghi tới đường chưa có vẫn bị chặn ở lớp bảo vệ trước khi tới 404', async () => {
    const app = createApp({ pool: okPool, trustedFrontendOrigins: [ORIGIN] })

    expect((await request(app).post('/api/khong-co').send({})).status).toBe(403)
    expect((await request(app).post('/api/khong-co').set(writeHeaders).send({})).status).toBe(404)
  })

  it('preflight từ origin được cấu hình nhận 204 kèm CORS', async () => {
    const res = await request(createApp({ pool: okPool, trustedFrontendOrigins: [ORIGIN] }))
      .options('/api/auth/login')
      .set('Origin', ORIGIN)
      .set('Access-Control-Request-Method', 'POST')

    expect(res.status).toBe(204)
    expect(res.headers['access-control-allow-origin']).toBe(ORIGIN)
  })

  it('route health vẫn công khai cho probe không có Origin', async () => {
    const app = createApp({ pool: okPool, trustedFrontendOrigins: [ORIGIN] })

    expect((await request(app).get('/api/health/live')).status).toBe(200)
    expect((await request(app).get('/api/health/ready')).status).toBe(200)
  })
})

describe('quy ước chung của API', () => {
  it('mọi response có X-Request-Id và Cache-Control no-store, khớp requestId trong lỗi', async () => {
    const res = await request(createApp({ pool: okPool })).get('/api/khong-ton-tai')

    expect(res.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/)
    expect(res.headers['cache-control']).toBe('no-store')
    expect(res.body.error.requestId).toBe(res.headers['x-request-id'])
  })

  it('đường API không tồn tại trả JSON 404, không phải HTML', async () => {
    const res = await request(createApp({ pool: okPool })).get('/api/khong-ton-tai')

    expect(res.status).toBe(404)
    expect(res.headers['content-type']).toMatch(/application\/json/)
    expect(res.body.error.code).toBe('NOT_FOUND')
  })

  it('response JSON không có ETag (docs/API.md mục 1: không ETag cache ở MVP)', async () => {
    const app = createApp({ pool: okPool })

    for (const path of ['/api/health/live', '/api/health/ready', '/api/khong-ton-tai']) {
      const res = await request(app).get(path)
      expect(res.headers.etag).toBeUndefined()
      expect(res.headers['cache-control']).toBe('no-store')
    }
  })

  it('không lộ header X-Powered-By', async () => {
    const res = await request(createApp({ pool: okPool })).get('/api/health/live')

    expect(res.headers['x-powered-by']).toBeUndefined()
  })

  it('log request bỏ query string', async () => {
    const logRequest = vi.fn()
    await request(createApp({ pool: okPool, logRequest })).get('/api/health/live?token=SECRET')

    expect(logRequest).toHaveBeenCalledTimes(1)
    const entry = logRequest.mock.calls[0]![0]
    expect(entry.path).toBe('/api/health/live')
    expect(JSON.stringify(entry)).not.toContain('SECRET')
  })
})
