import { describe, expect, it } from 'vitest'
import { generateCsrfToken, generateSessionToken, hashToken, isTokenFormat } from './tokens.js'

describe('generateSessionToken', () => {
  it('token và hash đều là 64 ký tự hex thường', () => {
    const { token, tokenHash } = generateSessionToken()

    expect(token).toMatch(/^[0-9a-f]{64}$/)
    expect(tokenHash).toMatch(/^[0-9a-f]{64}$/)
  })

  it('hash khác token gốc và đúng là SHA-256 của token', () => {
    const { token, tokenHash } = generateSessionToken()

    expect(tokenHash).not.toBe(token)
    expect(tokenHash).toBe(hashToken(token))
  })

  it('mỗi lần sinh ra token khác nhau (1000 lần không trùng)', () => {
    const tokens = new Set(Array.from({ length: 1000 }, () => generateSessionToken().token))

    expect(tokens.size).toBe(1000)
  })
})

describe('hashToken', () => {
  it('khớp vectơ kiểm chuẩn của SHA-256 và ổn định giữa các lần gọi', () => {
    // SHA-256("abc") là vectơ kiểm trong FIPS 180-2.
    const expected = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'

    expect(hashToken('abc')).toBe(expected)
    expect(hashToken('abc')).toBe(expected)
  })

  it('hai token khác nhau cho hai hash khác nhau', () => {
    expect(hashToken('a'.repeat(64))).not.toBe(hashToken('b'.repeat(64)))
  })
})

describe('generateCsrfToken', () => {
  it('là 64 ký tự hex thường và độc lập với token đăng nhập', () => {
    const csrf = generateCsrfToken()
    const { token } = generateSessionToken()

    expect(csrf).toMatch(/^[0-9a-f]{64}$/)
    expect(csrf).not.toBe(token)
    expect(generateCsrfToken()).not.toBe(csrf)
  })
})

describe('isTokenFormat', () => {
  it('chấp nhận đúng 64 ký tự hex thường', () => {
    expect(isTokenFormat('a'.repeat(64))).toBe(true)
    expect(isTokenFormat('0123456789abcdef'.repeat(4))).toBe(true)
  })

  it('từ chối chữ hoa, sai độ dài, ký tự lạ, xuống dòng và kiểu không phải chuỗi', () => {
    expect(isTokenFormat('A'.repeat(64))).toBe(false)
    expect(isTokenFormat('a'.repeat(63))).toBe(false)
    expect(isTokenFormat('a'.repeat(65))).toBe(false)
    expect(isTokenFormat('g'.repeat(64))).toBe(false)
    expect(isTokenFormat('a'.repeat(63) + '\n')).toBe(false)
    expect(isTokenFormat('')).toBe(false)
    expect(isTokenFormat(undefined)).toBe(false)
    expect(isTokenFormat(null)).toBe(false)
    expect(isTokenFormat(123)).toBe(false)
    expect(isTokenFormat(['a'.repeat(64)])).toBe(false)
  })
})
