import { existsSync } from 'node:fs'
import { createApp } from './app.js'
import { ConfigError, loadConfig } from './config/env.js'
import { createDb } from './db/client.js'
import { createPool } from './db/pool.js'
import { describeError } from './lib/describe-error.js'

// Chạy từ thư mục apps/api (npm run dev --workspace=@teamboard/api) nên .env nằm ở thư mục hiện tại.
if (existsSync('.env')) {
  process.loadEnvFile('.env')
}

let config
try {
  config = loadConfig(process.env)
} catch (error) {
  if (error instanceof ConfigError) {
    // Fail fast: thiếu/sai cấu hình thì không khởi động (docs/THIET-KE.md NFR-10).
    console.error(error.message)
    process.exit(1)
  }
  throw error
}

const pool = createPool(config.databaseUrl)

const app = createApp({
  pool,
  auth: { db: createDb(pool), sessionCookie: config.sessionCookie },
  trustedFrontendOrigins: config.trustedFrontendOrigins,
  trustProxy: config.trustProxy,
  uploadDir: config.uploadDir,
  rateLimit: config.rateLimit,
  logRequest: entry => console.log(JSON.stringify({ level: 'info', msg: 'request', ...entry })),
  logError: (requestId, error) =>
    console.error(
      JSON.stringify({
        level: 'error',
        msg: 'unhandled',
        requestId,
        error: describeError(error),
      }),
    ),
})

const server = app.listen(config.port, config.host, () => {
  console.log(JSON.stringify({ level: 'info', msg: 'listening', host: config.host, port: config.port }))
})

// Tắt êm: ngừng nhận request mới, đóng pool rồi thoát; có hạn chót để không treo.
function shutdown(signal: string) {
  console.log(JSON.stringify({ level: 'info', msg: 'shutdown', signal }))
  const forceExit = setTimeout(() => process.exit(1), 10_000)
  forceExit.unref()
  server.close(() => {
    pool.end().finally(() => process.exit(0))
  })
}

process.on('SIGINT', () => shutdown('SIGINT'))
process.on('SIGTERM', () => shutdown('SIGTERM'))
