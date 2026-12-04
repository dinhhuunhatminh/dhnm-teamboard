import { randomBytes, scrypt as scryptCallback } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { hashPassword, verifyPassword, verifyPasswordOrDummy } from './password.js'

// Băm hash với tham số tùy ý theo đúng định dạng, để thử tương thích ngược và chuỗi bị sửa.
function craftHash(n: number, r: number, p: number, password: string): Promise<string> {
  const salt = randomBytes(16)
  return new Promise((resolve, reject) => {
    scryptCallback(password, salt, 64, { N: n, r, p, maxmem: 128 * n * r * 4 }, (error, key) => {
      if (error) reject(error)
      else resolve(['scrypt', n, r, p, salt.toString('base64'), key.toString('base64')].join('$'))
    })
  })
}

describe('hashPassword / verifyPassword', () => {
  it('đúng mật khẩu thì khớp, sai thì không', async () => {
    const stored = await hashPassword('matkhau12345')

    expect(await verifyPassword('matkhau12345', stored)).toBe(true)
    expect(await verifyPassword('matkhau12346', stored)).toBe(false)
    expect(await verifyPassword('', stored)).toBe(false)
  })

  it('chuỗi băm có dạng scrypt$N$r$p$salt$hash và không chứa mật khẩu gốc', async () => {
    const stored = await hashPassword('matkhau12345')

    expect(stored).toMatch(/^scrypt\$131072\$8\$1\$[A-Za-z0-9+/]+=*\$[A-Za-z0-9+/]+=*$/)
    expect(stored).not.toContain('matkhau12345')
  })

  it('cùng một mật khẩu cho hai chuỗi khác nhau nhờ salt, và cả hai đều xác minh được', async () => {
    const [a, b] = await Promise.all([hashPassword('matkhau12345'), hashPassword('matkhau12345')])

    expect(a).not.toBe(b)
    expect(await verifyPassword('matkhau12345', a)).toBe(true)
    expect(await verifyPassword('matkhau12345', b)).toBe(true)
  })

  it('không trim và không đổi chữ hoa/thường: khoảng trắng và hoa thường là một phần mật khẩu', async () => {
    const stored = await hashPassword('  Mat Khau  ')

    expect(await verifyPassword('  Mat Khau  ', stored)).toBe(true)
    expect(await verifyPassword('Mat Khau', stored)).toBe(false)
    expect(await verifyPassword('  mat khau  ', stored)).toBe(false)
  })

  it('hỗ trợ tiếng Việt và emoji', async () => {
    const password = 'Mật khẩu số 1 ✓ 🔐'
    const stored = await hashPassword(password)

    expect(await verifyPassword(password, stored)).toBe(true)
    expect(await verifyPassword('Mat khau so 1', stored)).toBe(false)
  })

  it('không chặn event loop: timer vẫn chạy trong lúc băm', async () => {
    let ticks = 0
    const timer = setInterval(() => {
      ticks += 1
    }, 5)
    try {
      await hashPassword('matkhau12345')
    } finally {
      clearInterval(timer)
    }

    // Nếu dùng scryptSync, event loop bị chặn suốt lúc băm và ticks gần như bằng 0.
    expect(ticks).toBeGreaterThanOrEqual(3)
  })

  it('xác minh được hash tạo bằng tham số cũ (tham số nằm trong chuỗi)', async () => {
    const old = await craftHash(1024, 8, 1, 'matkhau12345')

    expect(await verifyPassword('matkhau12345', old)).toBe(true)
    expect(await verifyPassword('sai-mat-khau', old)).toBe(false)
  })
})

describe('chuỗi băm hỏng hoặc độc hại: trả false, không ném lỗi', () => {
  const valid = 'AAAAAAAAAAAAAAAAAAAAAA=='
  const key = 'A'.repeat(86) + '=='

  const cases: Record<string, string> = {
    'chuỗi rỗng': '',
    'không phải định dạng': 'khong-phai-chuoi-bam',
    'sai tên thuật toán': `bcrypt$1024$8$1$${valid}$${key}`,
    'thiếu phần': `scrypt$1024$8$1$${valid}`,
    'thừa phần': `scrypt$1024$8$1$${valid}$${key}$them`,
    'N không phải số': `scrypt$abc$8$1$${valid}$${key}`,
    'N không phải lũy thừa của 2': `scrypt$1000$8$1$${valid}$${key}`,
    'N bằng 0': `scrypt$0$8$1$${valid}$${key}`,
    'N bằng 1': `scrypt$1$8$1$${valid}$${key}`,
    'N âm': `scrypt$-1024$8$1$${valid}$${key}`,
    'N khổng lồ (có thể làm cạn bộ nhớ)': `scrypt$1073741824$8$1$${valid}$${key}`,
    'r khổng lồ': `scrypt$1024$1000000$1$${valid}$${key}`,
    'p khổng lồ': `scrypt$1024$8$1000000$${valid}$${key}`,
    'r bằng 0': `scrypt$1024$0$1$${valid}$${key}`,
    'tham số vượt ngân sách bộ nhớ': `scrypt$1048576$16$1$${valid}$${key}`,
    'salt không phải base64': `scrypt$1024$8$1$@@@@$${key}`,
    'salt quá ngắn': `scrypt$1024$8$1$AAAA$${key}`,
    'hash không phải base64': `scrypt$1024$8$1$${valid}$@@@@`,
    'hash quá ngắn': `scrypt$1024$8$1$${valid}$AAAA`,
  }

  for (const [name, stored] of Object.entries(cases)) {
    it(`từ chối: ${name}`, async () => {
      const started = performance.now()

      await expect(verifyPassword('matkhau12345', stored)).resolves.toBe(false)

      // Bị loại ngay từ bước kiểm tra, không tốn công băm.
      expect(performance.now() - started).toBeLessThan(100)
    })
  }
})

describe('verifyPasswordOrDummy', () => {
  it('có hash thật thì hoạt động như verifyPassword', async () => {
    const stored = await hashPassword('matkhau12345')

    expect(await verifyPasswordOrDummy('matkhau12345', stored)).toBe(true)
    expect(await verifyPasswordOrDummy('sai', stored)).toBe(false)
  })

  it('không có user (hash null) luôn trả false, kể cả khi gửi đúng "mật khẩu của hash giả"', async () => {
    expect(await verifyPasswordOrDummy('matkhau12345', null)).toBe(false)
    expect(await verifyPasswordOrDummy('', null)).toBe(false)
  })

  it('không có user vẫn tốn thời gian băm, ngang đường có user (chống dò email qua độ trễ)', async () => {
    const stored = await hashPassword('matkhau12345')
    await verifyPasswordOrDummy('x', null) // khởi tạo hash giả trước khi đo

    const time = async (fn: () => Promise<unknown>) => {
      const started = performance.now()
      await fn()
      return performance.now() - started
    }
    const real = await time(() => verifyPasswordOrDummy('sai', stored))
    const dummy = await time(() => verifyPasswordOrDummy('sai', null))

    // Một lần băm đầy đủ tốn hàng chục ms; đường "không có user" không được rẻ hơn rõ rệt.
    expect(real).toBeGreaterThan(20)
    expect(dummy).toBeGreaterThan(real * 0.5)
  })
})
