import { describe, expect, it } from 'vitest'
import { ConfigError, loadConfig } from './env.js'

const validUrl = 'postgres://user:SECRET_PASSWORD@127.0.0.1:5433/db'

describe('loadConfig', () => {
  it('đọc cấu hình hợp lệ và áp dụng giá trị mặc định', () => {
    const config = loadConfig({ DATABASE_URL: validUrl })

    expect(config).toEqual({
      nodeEnv: 'development',
      host: '127.0.0.1',
      port: 3001,
      databaseUrl: validUrl,
      trustedFrontendOrigins: ['http://127.0.0.1:5173', 'http://localhost:5173'],
      sessionCookie: { name: 'teamboard_session_dev', secure: false },
      trustProxy: 0,
      uploadDir: 'uploads',
      rateLimit: { generalPerMinute: 120, authPerMinute: 10 },
    })
  })

  it('đổi PORT từ chuỗi sang số', () => {
    expect(loadConfig({ DATABASE_URL: validUrl, PORT: '4000' }).port).toBe(4000)
  })

  it('từ chối khi thiếu DATABASE_URL', () => {
    expect(() => loadConfig({})).toThrow(ConfigError)
    expect(() => loadConfig({})).toThrow(/DATABASE_URL/)
  })

  it('từ chối PORT không phải số hoặc ngoài khoảng', () => {
    expect(() => loadConfig({ DATABASE_URL: validUrl, PORT: 'abc' })).toThrow(/PORT/)
    expect(() => loadConfig({ DATABASE_URL: validUrl, PORT: '0' })).toThrow(/PORT/)
    expect(() => loadConfig({ DATABASE_URL: validUrl, PORT: '70000' })).toThrow(/PORT/)
  })

  it('từ chối NODE_ENV lạ', () => {
    expect(() => loadConfig({ DATABASE_URL: validUrl, NODE_ENV: 'staging' })).toThrow(/NODE_ENV/)
  })

  it('từ chối DATABASE_URL sai giao thức', () => {
    expect(() => loadConfig({ DATABASE_URL: 'mysql://u:p@h/db' })).toThrow(/DATABASE_URL/)
  })

  it('thông báo lỗi không bao giờ chứa giá trị bí mật', () => {
    const bad = 'mysql://user:SECRET_PASSWORD@host/db'
    let message = ''
    try {
      loadConfig({ DATABASE_URL: bad })
    } catch (error) {
      message = (error as Error).message
    }

    expect(message).not.toBe('')
    expect(message).not.toContain('SECRET_PASSWORD')
    expect(message).not.toContain(bad)
  })
})

describe('TRUSTED_FRONTEND_ORIGINS', () => {
  const load = (origins: string, nodeEnv = 'development') =>
    loadConfig({ DATABASE_URL: validUrl, NODE_ENV: nodeEnv, TRUSTED_FRONTEND_ORIGINS: origins })

  it('đọc danh sách, bỏ khoảng trắng và phần tử rỗng', () => {
    const config = load(' http://127.0.0.1:5173 ,, https://app.example.com ')

    expect(config.trustedFrontendOrigins).toEqual(['http://127.0.0.1:5173', 'https://app.example.com'])
  })

  const invalid: Record<string, string> = {
    'wildcard': '*',
    'wildcard trong tên miền': 'https://*.example.com',
    'có đường dẫn': 'https://app.example.com/app',
    'dấu / cuối': 'https://app.example.com/',
    'thiếu scheme': 'app.example.com',
    'scheme không phải http(s)': 'ftp://app.example.com',
    'chuỗi null': 'null',
    'danh sách rỗng': ' , ',
    'có một phần tử sai trong danh sách': 'https://ok.example.com,https://bad.example.com/x',
  }

  for (const [name, value] of Object.entries(invalid)) {
    it(`từ chối: ${name}`, () => {
      expect(() => load(value)).toThrow(ConfigError)
      expect(() => load(value)).toThrow(/TRUSTED_FRONTEND_ORIGINS/)
    })
  }

  it('thông báo lỗi không in lại giá trị đã nhập', () => {
    const value = 'https://bi-mat.example.com/duong-dan-rieng'
    let message = ''
    try {
      load(value)
    } catch (error) {
      message = (error as Error).message
    }

    expect(message).toMatch(/TRUSTED_FRONTEND_ORIGINS/)
    expect(message).not.toContain('bi-mat.example.com')
  })

  it('production bắt buộc khai báo, không dùng mặc định dev', () => {
    expect(() => loadConfig({ DATABASE_URL: validUrl, NODE_ENV: 'production' })).toThrow(/TRUSTED_FRONTEND_ORIGINS/)
  })

  it('production chỉ chấp nhận https', () => {
    expect(() => load('http://app.example.com', 'production')).toThrow(/https/)
    expect(load('https://app.example.com', 'production').trustedFrontendOrigins).toEqual(['https://app.example.com'])
  })
})

describe('TRUST_PROXY và giới hạn tần suất', () => {
  const load = (extra: Record<string, string>) => loadConfig({ DATABASE_URL: validUrl, ...extra })

  it('đọc giá trị tùy chỉnh', () => {
    const config = load({ TRUST_PROXY: '1', RATE_LIMIT_GENERAL_PER_MINUTE: '300', RATE_LIMIT_AUTH_PER_MINUTE: '5' })

    expect(config.trustProxy).toBe(1)
    expect(config.rateLimit).toEqual({ generalPerMinute: 300, authPerMinute: 5 })
  })

  it('mặc định không tin X-Forwarded-For (TRUST_PROXY=0)', () => {
    expect(load({}).trustProxy).toBe(0)
  })

  const invalid: Record<string, Record<string, string>> = {
    'TRUST_PROXY âm': { TRUST_PROXY: '-1' },
    'TRUST_PROXY quá lớn': { TRUST_PROXY: '11' },
    'TRUST_PROXY không phải số': { TRUST_PROXY: 'true' },
    'TRUST_PROXY là số thực': { TRUST_PROXY: '1.5' },
    'giới hạn chung bằng 0': { RATE_LIMIT_GENERAL_PER_MINUTE: '0' },
    'giới hạn auth bằng 0': { RATE_LIMIT_AUTH_PER_MINUTE: '0' },
    'giới hạn auth không phải số': { RATE_LIMIT_AUTH_PER_MINUTE: 'nhieu' },
    'giới hạn chung quá lớn': { RATE_LIMIT_GENERAL_PER_MINUTE: '100001' },
  }
  for (const [name, env] of Object.entries(invalid)) {
    it(`từ chối: ${name}`, () => {
      expect(() => load(env)).toThrow(ConfigError)
      expect(() => load(env)).toThrow(/TRUST_PROXY|RATE_LIMIT/)
    })
  }
})

describe('cookie phiên theo môi trường', () => {
  const cookieFor = (nodeEnv: string) =>
    loadConfig({
      DATABASE_URL: validUrl,
      NODE_ENV: nodeEnv,
      TRUSTED_FRONTEND_ORIGINS: nodeEnv === 'production' ? 'https://app.example.com' : undefined,
    }).sessionCookie

  it('production dùng tên __Host- và Secure', () => {
    expect(cookieFor('production')).toEqual({ name: '__Host-teamboard_session', secure: true })
  })

  it('development và test dùng tên dev, không Secure (HTTP localhost)', () => {
    expect(cookieFor('development')).toEqual({ name: 'teamboard_session_dev', secure: false })
    expect(cookieFor('test')).toEqual({ name: 'teamboard_session_dev', secure: false })
  })
})
