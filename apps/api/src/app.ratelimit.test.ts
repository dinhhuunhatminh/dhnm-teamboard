import type pg from 'pg'
import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { createApp } from './app.js'
import { createDb } from './db/client.js'
import type { DbPool } from './db/pool.js'

// Các test này chỉ dùng request bị từ chối sớm (body sai, chưa có cookie) nên không bao giờ chạm database.
// Pool giả ném lỗi nếu có truy vấn bất ngờ, khi đó test sẽ thấy 500 thay vì kết quả mong đợi.
const noDb = {
  query: () => {
    throw new Error('truy vấn database ngoài dự kiến')
  },
} as unknown as DbPool & pg.Pool

const ORIGIN = 'https://app.example.com'
const EVIL = 'https://evil.example.com'
const writeHeaders = { Origin: ORIGIN, 'X-TeamBoard-Client': 'web', 'Content-Type': 'application/json' }

type Limits = { generalPerMinute?: number; authPerMinute?: number }

function buildApp(limits: Limits = {}, trustProxy = 0) {
  return createApp({
    pool: noDb,
    auth: { db: createDb(noDb), sessionCookie: { name: 'teamboard_session_dev', secure: false } },
    trustedFrontendOrigins: [ORIGIN],
    trustProxy,
    rateLimit: { generalPerMinute: limits.generalPerMinute ?? 100_000, authPerMinute: limits.authPerMinute ?? 100_000 },
  })
}

// Body sai nên bị 400 ngay ở bước kiểm dữ liệu, nhưng vẫn đi qua và bị đếm bởi bộ giới hạn.
const badLogin = (app: ReturnType<typeof buildApp>, path = '/api/auth/login', extra: Record<string, string> = {}) =>
  request(app).post(path).set({ ...writeHeaders, ...extra }).send({})
const badRegister = (app: ReturnType<typeof buildApp>) =>
  request(app).post('/api/auth/register').set(writeHeaders).send({})

describe('giới hạn riêng cho register và login', () => {
  it('chung một bộ đếm cho cả hai endpoint: vượt giới hạn thì 429 kèm Retry-After', async () => {
    const app = buildApp({ authPerMinute: 3 })

    expect((await badRegister(app)).status).toBe(400)
    expect((await badLogin(app)).status).toBe(400)
    expect((await badRegister(app)).status).toBe(400)
    const blocked = await badLogin(app)

    expect(blocked.status).toBe(429)
    expect(blocked.body.error.code).toBe('RATE_LIMITED')
    expect(blocked.headers['ratelimit-limit']).toBe('3')
    expect(blocked.headers['ratelimit-remaining']).toBe('0')
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThanOrEqual(1)
    expect(Number(blocked.headers['retry-after'])).toBeLessThanOrEqual(60)
  })

  it('response 429 vẫn có header CORS của origin hợp lệ để trình duyệt đọc được lý do', async () => {
    const app = buildApp({ authPerMinute: 1 })
    await badLogin(app)
    const blocked = await badLogin(app)

    expect(blocked.status).toBe(429)
    expect(blocked.headers['access-control-allow-origin']).toBe(ORIGIN)
    expect(blocked.headers['access-control-expose-headers']).toContain('Retry-After')
  })

  it('đổi hoa/thường hoặc thêm dấu / cuối vẫn bị đếm chung, không lách được giới hạn', async () => {
    const app = buildApp({ authPerMinute: 2 })

    expect((await badLogin(app, '/api/auth/LOGIN')).status).toBe(400)
    expect((await badLogin(app, '/api/auth/login/')).status).toBe(400)
    expect((await badLogin(app, '/api/auth/login')).status).toBe(429)
    expect((await badLogin(app, '/api/auth/Register/')).status).toBe(429)
  })

  it('chỉ áp cho register/login: GET /session và logout không tiêu hao ngân sách auth', async () => {
    const app = buildApp({ authPerMinute: 1 })

    for (let i = 0; i < 3; i++) {
      expect((await request(app).get('/api/auth/session')).status).toBe(401)
    }
    expect((await request(app).post('/api/auth/logout').set(writeHeaders).send({})).status).toBe(401)
    expect((await badLogin(app)).status).toBe(400)
  })
})

describe('giới hạn chung cho mọi /api', () => {
  it('vượt giới hạn thì 429, kể cả với đường chưa tồn tại', async () => {
    const app = buildApp({ generalPerMinute: 3 })

    for (let i = 0; i < 3; i++) {
      expect((await request(app).get('/api/auth/session')).status).toBe(401)
    }

    expect((await request(app).get('/api/auth/session')).status).toBe(429)
    expect((await request(app).get('/api/khong-co')).status).toBe(429)
  })

  it('/api/health được miễn dù ngân sách chung đã cạn', async () => {
    const app = buildApp({ generalPerMinute: 2 })
    await request(app).get('/api/auth/session')
    await request(app).get('/api/auth/session')
    expect((await request(app).get('/api/auth/session')).status).toBe(429)

    const live = await request(app).get('/api/health/live')

    expect(live.status).toBe(200)
    expect(live.headers['ratelimit-limit']).toBeUndefined()
  })

  it('health không ăn vào ngân sách người dùng', async () => {
    const app = buildApp({ generalPerMinute: 2 })

    for (let i = 0; i < 10; i++) {
      expect((await request(app).get('/api/health/live')).status).toBe(200)
    }
    expect((await request(app).get('/api/auth/session')).status).toBe(401)
    expect((await request(app).get('/api/auth/session')).status).toBe(401)
  })

  it('tên chỉ giống health (/api/healthx) không được miễn', async () => {
    const app = buildApp({ generalPerMinute: 1 })
    await request(app).get('/api/auth/session')

    expect((await request(app).get('/api/healthx')).status).toBe(429)
    expect((await request(app).get('/api/HEALTH/live')).status).toBe(429)
  })

  it('đã bị chặn bởi giới hạn chung thì không còn tới được route login', async () => {
    const app = buildApp({ generalPerMinute: 1, authPerMinute: 100 })
    await request(app).get('/api/auth/session')

    const res = await badLogin(app)

    expect(res.status).toBe(429)
    expect(res.headers['ratelimit-limit']).toBe('1')
  })

  it('cả hai bộ đếm cùng áp dụng cho login: cái nào cạn trước thì chặn', async () => {
    const app = buildApp({ generalPerMinute: 100, authPerMinute: 2 })
    await badLogin(app)
    await badLogin(app)
    const blocked = await badLogin(app)

    expect(blocked.status).toBe(429)
    expect(blocked.headers['ratelimit-limit']).toBe('2')
  })
})

describe('xác định IP: TRUST_PROXY', () => {
  const spoof = (app: ReturnType<typeof buildApp>, ip: string) =>
    badLogin(app, '/api/auth/login', { 'X-Forwarded-For': ip })

  it('không khai báo proxy: giả mạo X-Forwarded-For không vượt được giới hạn', async () => {
    const app = buildApp({ authPerMinute: 2 }, 0)

    const statuses: number[] = []
    for (const ip of ['198.51.100.1', '198.51.100.2', '198.51.100.3', '198.51.100.4', '198.51.100.5']) {
      statuses.push((await spoof(app, ip)).status)
    }

    expect(statuses).toEqual([400, 400, 429, 429, 429])
  })

  it('có một proxy tin cậy: mỗi IP thật phía sau proxy có ngân sách riêng', async () => {
    const app = buildApp({ authPerMinute: 2 }, 1)

    expect((await spoof(app, '198.51.100.1')).status).toBe(400)
    expect((await spoof(app, '198.51.100.1')).status).toBe(400)
    expect((await spoof(app, '198.51.100.1')).status).toBe(429)

    expect((await spoof(app, '198.51.100.2')).status).toBe(400)
  })

  it('có một proxy tin cậy: chỉ lấy IP do proxy thêm vào cuối chuỗi, phần client tự gắn thêm bị bỏ qua', async () => {
    const app = buildApp({ authPerMinute: 2 }, 1)

    // Client giả mạo đầu chuỗi; proxy tin cậy (1 lớp) luôn nối IP thật vào cuối nên khóa là 198.51.100.9.
    const statuses: number[] = []
    for (const fake of ['10.0.0.1', '10.0.0.2', '10.0.0.3']) {
      statuses.push((await spoof(app, `${fake}, 198.51.100.9`)).status)
    }

    expect(statuses).toEqual([400, 400, 429])
  })
})

describe('thứ tự với lớp Origin', () => {
  it('request từ origin lạ bị 403 trước và KHÔNG tiêu hao ngân sách (trang lạ không làm cạn quota của người dùng)', async () => {
    const app = buildApp({ authPerMinute: 2 })

    for (let i = 0; i < 6; i++) {
      const res = await badLogin(app, '/api/auth/login', { Origin: EVIL })
      expect(res.status).toBe(403)
      expect(res.body.error.code).toBe('ORIGIN_NOT_ALLOWED')
    }

    expect((await badLogin(app)).status).toBe(400)
    expect((await badLogin(app)).status).toBe(400)
    expect((await badLogin(app)).status).toBe(429)
  })

  it('giới hạn đứng trước việc đọc body: request bị chặn không bị phân tích JSON', async () => {
    const app = buildApp({ generalPerMinute: 1 })
    await request(app).get('/api/auth/session')

    // JSON hỏng sẽ trả 400 INVALID_JSON nếu bị phân tích; bị chặn trước thì phải là 429.
    const res = await request(app).post('/api/auth/login').set(writeHeaders).send('{hong')

    expect(res.status).toBe(429)
  })
})
