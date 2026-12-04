import { describe, expect, it } from 'vitest'
import { readCookie } from './cookies.js'

describe('readCookie', () => {
  it('đọc đúng cookie theo tên trong nhiều cookie', () => {
    expect(readCookie('a=1; teamboard_session_dev=abc; b=2', 'teamboard_session_dev')).toBe('abc')
  })

  it('chịu được khoảng trắng thừa và giá trị chứa dấu =', () => {
    expect(readCookie('  x = y ;  tok = a=b=c  ', 'tok')).toBe('a=b=c')
  })

  it('không có header hoặc không có cookie đó thì trả undefined', () => {
    expect(readCookie(undefined, 'tok')).toBeUndefined()
    expect(readCookie('', 'tok')).toBeUndefined()
    expect(readCookie('other=1', 'tok')).toBeUndefined()
  })

  it('không nhầm tên có hậu tố/tiền tố giống nhau', () => {
    expect(readCookie('xtok=1; tokx=2', 'tok')).toBeUndefined()
    expect(readCookie('__Host-tok=1', 'tok')).toBeUndefined()
  })

  it('cookie trùng tên thì coi như không có (mơ hồ, tránh bị đánh lừa)', () => {
    expect(readCookie('tok=aaa; tok=bbb', 'tok')).toBeUndefined()
  })

  it('bỏ qua phần không có dấu =', () => {
    expect(readCookie('lung-tung; tok=1', 'tok')).toBe('1')
  })
})
