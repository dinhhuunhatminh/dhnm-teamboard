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
