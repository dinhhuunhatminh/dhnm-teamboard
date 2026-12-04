import pg from 'pg'

// Pool là nhóm kết nối PostgreSQL dùng lại giữa các request.
export function createPool(databaseUrl: string): pg.Pool {
  const pool = new pg.Pool({
    connectionString: databaseUrl,
    max: 10,
    connectionTimeoutMillis: 3000,
    idleTimeoutMillis: 30_000,
    // Giới hạn thời gian một câu SQL (docs/TRANSACTION.md mục 2.1: statement_timeout 5s).
    statement_timeout: 5000,
  })

  // Lỗi của connection đang rảnh trong pool (ví dụ DB bị dừng) không được làm sập tiến trình.
  pool.on('error', () => {})

  return pool
}

export type DbPool = Pick<pg.Pool, 'query'>
