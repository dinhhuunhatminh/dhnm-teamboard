import { randomBytes, scrypt as scryptCallback, timingSafeEqual, type ScryptOptions } from 'node:crypto'

// Tham số mặc định cho mật khẩu mới: N=2^17, r=8, p=1 (128 MiB bộ nhớ mỗi lần băm).
// Chúng được ghi kèm vào chuỗi băm nên sau này tăng thông số vẫn kiểm tra được mật khẩu cũ.
const N = 2 ** 17
const R = 8
const P = 1
const KEY_LENGTH = 64
const SALT_LENGTH = 16

// Giới hạn chấp nhận khi ĐỌC chuỗi đã lưu. Chuỗi lấy từ database không được quyết định
// lượng CPU/bộ nhớ ta phải bỏ ra (một dòng bị sửa thành N khổng lồ sẽ làm sập server).
const MAX_N = 2 ** 20
const MAX_R = 16
const MAX_P = 4
const MAX_MEMORY_BYTES = 256 * 1024 * 1024
const KEY_LENGTH_RANGE = [16, 128] as const
const SALT_LENGTH_RANGE = [8, 64] as const

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/
const DIGITS = /^\d{1,10}$/

// Bản scrypt bất đồng bộ chạy ở luồng phụ của libuv, không chặn event loop.
// scryptSync sẽ làm đơ mọi request khác trong lúc băm.
function scrypt(password: string, salt: Buffer, keyLength: number, options: ScryptOptions): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(password, salt, keyLength, options, (error, key) => (error ? reject(error) : resolve(key)))
  })
}

// scrypt cần khoảng 128*N*r byte; cho dư gấp đôi để không vướng giới hạn mặc định của Node.
const maxmem = (n: number, r: number) => 128 * n * r * 2

// Kết quả có dạng: scrypt$N$r$p$salt$hash (salt và hash mã hóa base64).
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_LENGTH)
  const key = await scrypt(password, salt, KEY_LENGTH, { N, r: R, p: P, maxmem: maxmem(N, R) })
  return ['scrypt', N, R, P, salt.toString('base64'), key.toString('base64')].join('$')
}

type ParsedHash = { n: number; r: number; p: number; salt: Buffer; key: Buffer }

// Trả null nếu chuỗi sai dạng hoặc tham số ngoài giới hạn an toàn; không bao giờ ném lỗi.
function parseStoredHash(stored: string): ParsedHash | null {
  const parts = stored.split('$')
  if (parts.length !== 6 || parts[0] !== 'scrypt') return null

  const [, nText, rText, pText, saltText, keyText] = parts as [string, string, string, string, string, string]
  if (![nText, rText, pText].every(text => DIGITS.test(text))) return null
  if (!BASE64.test(saltText) || !BASE64.test(keyText)) return null

  const n = Number(nText)
  const r = Number(rText)
  const p = Number(pText)
  const isPowerOfTwo = n >= 2 && (n & (n - 1)) === 0
  if (!isPowerOfTwo || n > MAX_N) return null
  if (r < 1 || r > MAX_R || p < 1 || p > MAX_P) return null
  if (128 * n * r > MAX_MEMORY_BYTES) return null

  const salt = Buffer.from(saltText, 'base64')
  const key = Buffer.from(keyText, 'base64')
  if (salt.length < SALT_LENGTH_RANGE[0] || salt.length > SALT_LENGTH_RANGE[1]) return null
  if (key.length < KEY_LENGTH_RANGE[0] || key.length > KEY_LENGTH_RANGE[1]) return null

  return { n, r, p, salt, key }
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parsed = parseStoredHash(stored)
  if (!parsed) return false

  const actual = await scrypt(password, parsed.salt, parsed.key.length, {
    N: parsed.n,
    r: parsed.r,
    p: parsed.p,
    maxmem: maxmem(parsed.n, parsed.r),
  })
  // timingSafeEqual: thời gian so sánh không phụ thuộc số byte khớp.
  return timingSafeEqual(actual, parsed.key)
}

// Hash giả, tính một lần khi cần, dùng khi email không tồn tại.
let dummyHash: Promise<string> | undefined

// Login với email không có trong hệ thống vẫn tốn một lần băm đầy đủ, để thời gian phản hồi
// không tiết lộ email nào tồn tại (docs/TRANSACTION.md mục 7). Luôn trả false khi không có hash thật.
export async function verifyPasswordOrDummy(password: string, stored: string | null): Promise<boolean> {
  if (stored === null) {
    dummyHash ??= hashPassword(randomBytes(16).toString('hex'))
    await verifyPassword(password, await dummyHash)
    return false
  }
  return verifyPassword(password, stored)
}
