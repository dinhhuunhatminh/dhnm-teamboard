import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres'
import type pg from 'pg'

export type Db = NodePgDatabase

// Transaction mà Drizzle truyền vào callback của db.transaction(async tx => ...).
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

// Repository nhận db thường hoặc transaction. Nó không tự BEGIN/COMMIT: service điều phối một
// transaction và truyền cùng tx cho mọi repository tham gia (docs/TRANSACTION.md mục 2.1).
export type DbExecutor = Db | Tx

export function createDb(pool: pg.Pool): Db {
  return drizzle(pool)
}
