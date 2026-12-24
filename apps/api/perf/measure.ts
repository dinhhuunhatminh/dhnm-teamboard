// Đo thời gian phản hồi các API đọc hay dùng trên database teamboard_perf (xem perf/README.md).
// Chạy từ apps/api: npx tsx perf/measure.ts
import { createHash, randomUUID } from 'node:crypto'
import type { AddressInfo } from 'node:net'
import { createApp } from '../src/app.js'
import { createDb } from '../src/db/client.js'
import { createPool } from '../src/db/pool.js'

process.loadEnvFile('.env')
const url = new URL(process.env.TEST_DATABASE_URL!)
url.pathname = `/${process.env.PERF_DB ?? 'teamboard_perf'}`
const pool = createPool(url.toString())

const id = (seed: string) => {
  const raw = createHash('md5').update(seed).digest('hex')
  const h = `${raw.slice(0, 12)}4${raw.slice(13, 16)}8${raw.slice(17)}`
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

// Tạo phiên thẳng trong database (chỉ cần cho việc đo, khỏi đi qua đăng nhập).
const token = createHash('sha256').update(randomUUID()).digest('hex')
await pool.query(
  `insert into sessions (id, user_id, token_hash, csrf_token, expires_at) values ($1, $2, $3, $4, now() + interval '1 hour')`,
  [randomUUID(), id('u1'), createHash('sha256').update(token).digest('hex'), token],
)

const app = createApp({
  pool,
  auth: { db: createDb(pool), sessionCookie: { name: 's', secure: false } },
  rateLimit: { generalPerMinute: 100_000, authPerMinute: 100_000 },
  logError: (_id, error) => console.error((error as Error).message),
})
const server = app.listen(0, '127.0.0.1')
await new Promise(resolve => server.once('listening', resolve))
const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`

const ws = `/api/workspaces/${id('w1')}`
const project = `${ws}/projects/${id('p1-1')}`
const task = `${ws}/tasks/${id('t50')}`
const today = new Date().toISOString().slice(0, 10)

const cases: [string, string][] = [
  ['Danh sách nhóm', '/api/workspaces'],
  ['Danh sách dự án', `${ws}/projects`],
  ['Việc của dự án, trang 1', `${project}/tasks`],
  ['Việc của cả nhóm, trang 1', `${ws}/tasks`],
  ['Việc của cả nhóm, trang 1000', `${ws}/tasks?page=1000`],
  ['Việc của tôi', `${ws}/tasks?assignee=me`],
  ['Tìm theo tiêu đề', `${ws}/tasks?q=${encodeURIComponent('số 4321')}`],
  ['Sắp theo hạn', `${ws}/tasks?sort=dueDate&order=asc`],
  ['Sắp theo lần sửa', `${ws}/tasks?sort=updatedAt`],
  ['Bảng Kanban (100 thẻ)', `${project}/tasks?sort=position&order=asc&limit=100`],
  ['Tổng quan nhóm', `${ws}/summary?today=${today}`],
  ['Nhật ký nhóm', `${ws}/activity`],
  ['Nhật ký một việc', `${task}/activity`],
  ['Bình luận một việc', `${task}/comments`],
  ['Thông báo', '/api/notifications'],
  ['Số chưa đọc', '/api/notifications/unread-count'],
]

const RUNS = 40
console.log(`| API | p50 (ms) | p95 (ms) |\n|---|---|---|`)
for (const [name, path] of cases) {
  const times: number[] = []
  for (let i = 0; i < RUNS + 3; i += 1) {
    const started = performance.now()
    const res = await fetch(origin + path, { headers: { cookie: `s=${token}` } })
    await res.arrayBuffer()
    if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`)
    if (i >= 3) times.push(performance.now() - started) // 3 lần đầu chỉ để làm nóng cache
  }
  times.sort((a, b) => a - b)
  const at = (q: number) => times[Math.min(times.length - 1, Math.floor(q * times.length))]!.toFixed(1)
  console.log(`| ${name} | ${at(0.5)} | ${at(0.95)} |`)
}

server.close()
await pool.end()
