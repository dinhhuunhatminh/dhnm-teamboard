import { describe, expect, it } from 'vitest'
import { describeError } from './describe-error.js'

describe('describeError', () => {
  it('lỗi truy vấn: giữ mã và câu SQL, bỏ tham số và thông báo của PostgreSQL', () => {
    const cause = Object.assign(new Error('invalid input syntax: "BI-MAT"'), { code: '22P02', severity: 'ERROR' })
    const error = Object.assign(new Error('Failed query: select $1\nparams: BI-MAT', { cause }), { query: 'select $1' })
    const text = describeError(error)
    expect(text).toBe('database error code=22P02 query=select $1')
    expect(text).not.toContain('BI-MAT')
  })

  it('lỗi thường: giữ nguyên thông báo; giá trị không phải Error: unknown', () => {
    expect(describeError(new Error('hỏng đĩa'))).toBe('hỏng đĩa')
    expect(describeError('chuỗi')).toBe('unknown')
  })
})
