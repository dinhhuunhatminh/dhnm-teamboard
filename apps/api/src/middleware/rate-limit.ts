import type { Request, RequestHandler } from 'express'
import { sendError } from '../lib/api-error.js'

export const DEFAULT_GENERAL_PER_MINUTE = 120
export const DEFAULT_AUTH_PER_MINUTE = 10
const WINDOW_MS = 60_000

// Chuyển một địa chỉ IPv6 về 8 nhóm hextet; trả null nếu không đúng dạng.
function expandIPv6(address: string): number[] | null {
  const withoutZone = address.split('%')[0]!
  const halves = withoutZone.split('::')
  if (halves.length > 2) return null

  const toGroups = (part: string): number[] | null => {
    if (part === '') return []
    const groups: number[] = []
    const pieces = part.split(':')
    for (const [index, piece] of pieces.entries()) {
      // Đuôi dạng IPv4 nhúng (a.b.c.d) chiếm hai nhóm.
      if (piece.includes('.') && index === pieces.length - 1) {
        const octets = piece.split('.').map(Number)
        if (octets.length !== 4 || octets.some(o => !Number.isInteger(o) || o < 0 || o > 255)) return null
        groups.push(octets[0]! * 256 + octets[1]!, octets[2]! * 256 + octets[3]!)
        continue
      }
      if (!/^[0-9a-fA-F]{1,4}$/.test(piece)) return null
      groups.push(parseInt(piece, 16))
    }
    return groups
  }

  const head = toGroups(halves[0]!)
  if (!head) return null
  if (halves.length === 1) return head.length === 8 ? head : null

  const tail = toGroups(halves[1]!)
  if (!tail) return null
  const missing = 8 - head.length - tail.length
  if (missing < 1) return null
  return [...head, ...Array<number>(missing).fill(0), ...tail]
}

// Khóa đếm theo máy khách. IPv4 giữ nguyên (kể cả dạng IPv4 nhúng trong IPv6 ::ffff:a.b.c.d).
// IPv6 gom theo tiền tố /64: một người dùng thường có cả dải /64 và có thể xoay địa chỉ trong dải đó
// nên đếm theo từng địa chỉ sẽ cho họ vượt giới hạn dễ dàng.
export function clientKey(ip: string | undefined): string {
  if (!ip) return 'unknown'

  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(ip)
  if (mapped) return mapped[1]!

  if (!ip.includes(':')) return ip

  const groups = expandIPv6(ip)
  // Không phân tích được thì dùng nguyên chuỗi, không bỏ qua giới hạn.
  if (!groups) return ip
  return `${groups.slice(0, 4).map(g => g.toString(16)).join(':')}::/64`
}

export type RateLimiterOptions = {
  limit: number
  windowMs?: number
  // Đồng hồ có thể thay trong test để không phải chờ thật.
  now?: () => number
  // Trả true để bỏ qua giới hạn (ví dụ health check).
  skip?: (req: Request) => boolean
}

// Giới hạn cửa sổ cố định, đếm trong RAM theo IP (docs/THIET-KE.md mục 8.3): đủ cho MVP một server.
// Giới hạn đã biết: ngay quanh ranh giới hai cửa sổ có thể lọt tối đa gấp đôi; đếm không chia sẻ giữa nhiều
// tiến trình nên trước khi chạy nhiều server phải thay bằng bộ đếm dùng chung (Redis hoặc database).
export function createRateLimiter(options: RateLimiterOptions): RequestHandler {
  const { limit, windowMs = WINDOW_MS, now = Date.now, skip } = options
  const hits = new Map<string, { count: number; resetAt: number }>()

  // Dọn các khóa đã hết cửa sổ để Map không phình mãi; unref để timer không giữ tiến trình sống.
  setInterval(() => {
    const current = now()
    for (const [key, entry] of hits) {
      if (entry.resetAt <= current) hits.delete(key)
    }
  }, windowMs).unref()

  return (req, res, next) => {
    if (skip?.(req)) {
      next()
      return
    }

    const key = clientKey(req.ip)
    const current = now()

    let entry = hits.get(key)
    if (!entry || entry.resetAt <= current) {
      entry = { count: 0, resetAt: current + windowMs }
      hits.set(key, entry)
    }
    // Không đếm quá limit + 1: request bị chặn không làm lệch bộ đếm.
    entry.count = Math.min(entry.count + 1, limit + 1)

    const resetSeconds = Math.max(1, Math.ceil((entry.resetAt - current) / 1000))
    res.setHeader('RateLimit-Limit', String(limit))
    res.setHeader('RateLimit-Remaining', String(Math.max(0, limit - entry.count)))
    res.setHeader('RateLimit-Reset', String(resetSeconds))

    if (entry.count > limit) {
      res.setHeader('Retry-After', String(resetSeconds))
      sendError(res, 'RATE_LIMITED')
      return
    }
    next()
  }
}

// Health check không bị giới hạn để probe giám sát không tranh ngân sách với người dùng (docs/API.md mục 7).
// So khớp chính xác phân đoạn /health: tên khác như /healthx không được miễn.
export function isHealthPath(req: Request): boolean {
  return req.path === '/health' || req.path.startsWith('/health/')
}
