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
