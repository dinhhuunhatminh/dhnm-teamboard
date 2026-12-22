import { sql } from 'drizzle-orm'
import { ApiError } from '../lib/api-error.js'
import type { Db } from './client.js'

// Tx là đối tượng Drizzle truyền vào callback của db.transaction.
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

// Mã lỗi PostgreSQL (docs/TRANSACTION.md mục 2.3).
const DEADLOCK_DETECTED = '40P01'
const SERIALIZATION_FAILURE = '40001'
const LOCK_NOT_AVAILABLE = '55P03' // lock_timeout hết hạn
const QUERY_CANCELED = '57014' // statement_timeout hết hạn

// Drizzle có thể bọc lỗi của pg (lỗi gốc nằm ở .cause), nên tìm cả hai chỗ.
function pgCode(error: unknown): string | undefined {
  for (const candidate of [error, (error as { cause?: unknown } | null)?.cause]) {
    const code = (candidate as { code?: unknown } | null)?.code
    if (typeof code === 'string') return code
  }
  return undefined
}

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

// Chạy một transaction nghiệp vụ theo quy tắc chung của TeamBoard:
//  - SET LOCAL lock_timeout: chờ khóa tối đa 3s, không treo vô hạn. (statement_timeout 5s đã đặt ở pool.)
//  - Deadlock/serialization failure: transaction đã rollback nên chạy lại ĐÚNG MỘT lần sau một khoảng ngắn
//    ngẫu nhiên. Callback phải kiểm lại quyền và điều kiện từ đầu mỗi lần chạy (không giữ dữ liệu cũ).
//  - Hết thời gian chờ khóa/câu lệnh: trả 503 để client biết có thể thử lại sau.
// Callback KHÔNG được có hiệu ứng ra ngoài (gửi email, gọi mạng) vì có thể bị chạy lại.
export async function withTransaction<T>(
  db: Db,
  work: (tx: Tx) => Promise<T>,
  options: { lockTimeoutMs?: number } = {},
): Promise<T> {
  const lockTimeoutMs = options.lockTimeoutMs ?? 3000

  for (let attempt = 1; ; attempt++) {
    try {
      return await db.transaction(async tx => {
        // Số nguyên do code đặt (không phải input người dùng) nên nội suy trực tiếp là an toàn.
        await tx.execute(sql.raw(`SET LOCAL lock_timeout = ${Math.trunc(lockTimeoutMs)}`))
        return work(tx)
      })
    } catch (error) {
      const code = pgCode(error)
      if ((code === DEADLOCK_DETECTED || code === SERIALIZATION_FAILURE) && attempt === 1) {
        await wait(10 + Math.random() * 40)
        continue
      }
      if (code === LOCK_NOT_AVAILABLE || code === QUERY_CANCELED || code === DEADLOCK_DETECTED || code === SERIALIZATION_FAILURE) {
        throw new ApiError('TEMPORARILY_UNAVAILABLE')
      }
      throw error
    }
  }
}
