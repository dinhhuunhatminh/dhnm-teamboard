import express, { type Request } from 'express'
import request from 'supertest'
import { describe, expect, it, vi } from 'vitest'
import { clientKey, createRateLimiter, isHealthPath } from './rate-limit.js'
import { requestContext } from './request-context.js'

describe('clientKey', () => {
  it('thiếu IP thì dùng khóa chung "unknown", không bỏ qua giới hạn', () => {
    expect(clientKey(undefined)).toBe('unknown')
    expect(clientKey('')).toBe('unknown')
  })

  it('giữ nguyên IPv4', () => {
    expect(clientKey('203.0.113.5')).toBe('203.0.113.5')
  })

  it('IPv4 nhúng trong IPv6 (::ffff:a.b.c.d) quy về đúng IPv4 đó', () => {
    expect(clientKey('::ffff:203.0.113.5')).toBe('203.0.113.5')
    expect(clientKey('::FFFF:203.0.113.5')).toBe('203.0.113.5')
  })

  it('IPv6 gom theo tiền tố /64: khác nhau ở phần giao diện thì cùng khóa', () => {
    const a = clientKey('2001:db8:1:2:aaaa:bbbb:cccc:dddd')
    const b = clientKey('2001:db8:1:2:1111:2222:3333:4444')

    expect(a).toBe('2001:db8:1:2::/64')
    expect(b).toBe(a)
  })

  it('IPv6 khác /64 thì khác khóa', () => {
    expect(clientKey('2001:db8:1:2::1')).not.toBe(clientKey('2001:db8:1:3::1'))
    expect(clientKey('2001:db8:1:2::1')).not.toBe(clientKey('2001:db9:1:2::1'))
  })

  it('dạng nén, dạng đầy đủ và chữ hoa/thường cho cùng một khóa', () => {
    const expected = clientKey('2001:db8::1')

    expect(expected).toBe('2001:db8:0:0::/64')
    expect(clientKey('2001:0db8:0000:0000:0000:0000:0000:0001')).toBe(expected)
    expect(clientKey('2001:DB8::1')).toBe(expected)
  })

  it('xử lý ::1, ::, zone id và IPv4 nhúng ở đuôi', () => {
    expect(clientKey('::1')).toBe('0:0:0:0::/64')
    expect(clientKey('::')).toBe('0:0:0:0::/64')
    expect(clientKey('fe80::1%eth0')).toBe('fe80:0:0:0::/64')
    expect(clientKey('64:ff9b::192.0.2.1')).toBe('64:ff9b:0:0::/64')
  })

  it('chuỗi không phân tích được thì dùng nguyên chuỗi (không crash, không bỏ qua)', () => {
    for (const bad of ['zz::1', '1:2:3:4:5:6:7:8:9', ':::', '1::2::3', '12345::1', 'fe80::1.2.3']) {
      expect(clientKey(bad)).toBe(bad)
    }
  })
})

describe('isHealthPath', () => {
  const at = (path: string) => ({ path }) as Request

  it('chỉ miễn đúng /health và /health/...', () => {
    expect(isHealthPath(at('/health'))).toBe(true)
    expect(isHealthPath(at('/health/live'))).toBe(true)
    expect(isHealthPath(at('/health/ready'))).toBe(true)
  })

  it('không miễn tên chỉ giống tiền tố hoặc nằm ở chỗ khác', () => {
    for (const path of ['/healthx', '/health-check', '/healthz', '/', '/auth/health', '/auth/login', '/HEALTH/live']) {
      expect(isHealthPath(at(path))).toBe(false)
    }
  })
})

describe('createRateLimiter', () => {
  // App nhỏ dùng đồng hồ giả. trust proxy = 1 để phân biệt "máy khách" bằng X-Forwarded-For.
  function build(options: { limit: number; trustProxy?: number; skip?: (req: Request) => boolean }) {
    let now = 1_000_000
    const business = vi.fn()
    const app = express()
    app.set('trust proxy', options.trustProxy ?? 1)
    app.use(requestContext(() => {}))
    app.use(createRateLimiter({ limit: options.limit, now: () => now, skip: options.skip }))
    app.get('/x', (_req, res) => {
      business()
      res.json({ data: { ok: true } })
    })
    return { app, business, advance: (ms: number) => (now += ms) }
  }
  const from = (ip: string) => ({ 'X-Forwarded-For': ip })

  it('cho qua đến đúng giới hạn, request kế tiếp nhận 429 RATE_LIMITED', async () => {
    const { app, business } = build({ limit: 3 })

    for (let i = 0; i < 3; i++) {
      expect((await request(app).get('/x').set(from('198.51.100.1'))).status).toBe(200)
    }
    const blocked = await request(app).get('/x').set(from('198.51.100.1'))

    expect(blocked.status).toBe(429)
    expect(blocked.body.error.code).toBe('RATE_LIMITED')
    expect(blocked.body.error.requestId).toBe(blocked.headers['x-request-id'])
    expect(business).toHaveBeenCalledTimes(3)
  })

  it('RateLimit-Limit/Remaining/Reset giảm dần và Remaining về 0 khi bị chặn', async () => {
    const { app } = build({ limit: 3 })

    const remaining: string[] = []
    for (let i = 0; i < 4; i++) {
      const res = await request(app).get('/x').set(from('198.51.100.1'))
      expect(res.headers['ratelimit-limit']).toBe('3')
      expect(res.headers['ratelimit-reset']).toBe('60')
      remaining.push(res.headers['ratelimit-remaining']!)
    }

    expect(remaining).toEqual(['2', '1', '0', '0'])
  })

  it('chỉ response 429 có Retry-After, bằng số giây còn lại của cửa sổ (làm tròn lên, tối thiểu 1)', async () => {
    const { app, advance } = build({ limit: 1 })
    const ok = await request(app).get('/x').set(from('198.51.100.1'))
    expect(ok.headers['retry-after']).toBeUndefined()

    advance(10_500) // còn 49,5 giây → làm tròn lên 50
    const blocked = await request(app).get('/x').set(from('198.51.100.1'))
    expect(blocked.status).toBe(429)
    expect(blocked.headers['retry-after']).toBe('50')
    expect(blocked.headers['ratelimit-reset']).toBe('50')

    advance(49_300) // đã trôi 59,8 giây, còn 0,2 giây → vẫn báo tối thiểu 1 giây
    const almost = await request(app).get('/x').set(from('198.51.100.1'))
    expect(almost.status).toBe(429)
    expect(almost.headers['retry-after']).toBe('1')
  })

  it('hết cửa sổ thì được dùng lại từ đầu', async () => {
    const { app, advance } = build({ limit: 2 })
    for (let i = 0; i < 3; i++) await request(app).get('/x').set(from('198.51.100.1'))
    expect((await request(app).get('/x').set(from('198.51.100.1'))).status).toBe(429)

    advance(60_000)
    const again = await request(app).get('/x').set(from('198.51.100.1'))

    expect(again.status).toBe(200)
    expect(again.headers['ratelimit-remaining']).toBe('1')
  })

  it('request bị chặn không kéo dài cửa sổ: hết hạn đúng giờ dù vẫn bị gửi liên tục', async () => {
    const { app, advance } = build({ limit: 1 })
    await request(app).get('/x').set(from('198.51.100.1'))

    for (let i = 0; i < 5; i++) {
      advance(10_000)
      expect((await request(app).get('/x').set(from('198.51.100.1'))).status).toBe(429)
    }
    advance(10_000) // tổng 60 giây kể từ request đầu
    expect((await request(app).get('/x').set(from('198.51.100.1'))).status).toBe(200)
  })

  it('mỗi IP có ngân sách riêng', async () => {
    const { app } = build({ limit: 1 })
    await request(app).get('/x').set(from('198.51.100.1'))

    expect((await request(app).get('/x').set(from('198.51.100.1'))).status).toBe(429)
    expect((await request(app).get('/x').set(from('198.51.100.2'))).status).toBe(200)
  })

  it('hai địa chỉ IPv6 cùng /64 dùng chung một ngân sách', async () => {
    const { app } = build({ limit: 1 })
    await request(app).get('/x').set(from('2001:db8:1:2::1'))

    expect((await request(app).get('/x').set(from('2001:db8:1:2::ffff'))).status).toBe(429)
    expect((await request(app).get('/x').set(from('2001:db8:1:3::1'))).status).toBe(200)
  })

  it('không tin X-Forwarded-For khi không khai báo proxy: đổi header không vượt được giới hạn', async () => {
    const { app } = build({ limit: 2, trustProxy: 0 })

    const statuses: number[] = []
    for (const ip of ['198.51.100.1', '198.51.100.2', '198.51.100.3', '198.51.100.4']) {
      statuses.push((await request(app).get('/x').set(from(ip))).status)
    }

    expect(statuses).toEqual([200, 200, 429, 429])
  })

  it('skip trả true thì không đếm, không đặt header và không bao giờ bị chặn', async () => {
    const { app } = build({ limit: 1, skip: () => true })

    for (let i = 0; i < 5; i++) {
      const res = await request(app).get('/x').set(from('198.51.100.1'))
      expect(res.status).toBe(200)
      expect(res.headers['ratelimit-limit']).toBeUndefined()
    }
  })

  it('response 429 là JSON theo định dạng chung và không bị cache', async () => {
    const { app } = build({ limit: 1 })
    await request(app).get('/x').set(from('198.51.100.1'))
    const blocked = await request(app).get('/x').set(from('198.51.100.1'))

    expect(blocked.headers['content-type']).toMatch(/application\/json/)
    expect(blocked.headers['cache-control']).toBe('no-store')
    expect(typeof blocked.body.error.message).toBe('string')
  })
})
