import { z } from 'zod'

const DEFAULT_DEV_ORIGINS = 'http://127.0.0.1:5173,http://localhost:5173'

// Số nguyên trong khoảng [min, max], mặc định fallback. Thông báo chỉ nêu tên biến, không in giá trị.
const integerEnv = (name: string, min: number, max: number, fallback: number) =>
  z
    .string()
    .regex(/^\d{1,6}$/, `${name} phải là số nguyên không âm`)
    .transform(Number)
    .pipe(z.number().int().min(min, `${name} phải từ ${min} đến ${max}`).max(max, `${name} phải từ ${min} đến ${max}`))
    .default(fallback)

// Thông báo lỗi chỉ nêu TÊN biến và quy tắc, không bao giờ in giá trị (DATABASE_URL chứa mật khẩu).
const envSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'], 'NODE_ENV phải là development, test hoặc production')
    .default('development'),
  HOST: z.string().min(1, 'HOST không được rỗng').default('127.0.0.1'),
  PORT: z
    .string()
    .regex(/^\d{1,5}$/, 'PORT phải là số nguyên')
    .transform(Number)
    .pipe(z.number().int().min(1, 'PORT phải từ 1 đến 65535').max(65535, 'PORT phải từ 1 đến 65535'))
    .default(3001),
  DATABASE_URL: z
    .string('Thiếu DATABASE_URL')
    .regex(/^postgres(ql)?:\/\//, 'DATABASE_URL phải bắt đầu bằng postgres:// hoặc postgresql://'),
  // Danh sách origin của frontend được phép gọi API, ngăn cách bằng dấu phẩy (docs/TRANSACTION.md mục 8).
  TRUSTED_FRONTEND_ORIGINS: z.string().optional(),
  // Số lớp reverse proxy đứng trước server (Caddy = 1). 0 = không tin X-Forwarded-For, dùng IP kết nối trực tiếp.
  // Đặt sai sẽ làm giới hạn tần suất dùng nhầm IP: quá cao cho phép giả mạo IP, quá thấp gom mọi người về IP của proxy.
  TRUST_PROXY: integerEnv('TRUST_PROXY', 0, 10, 0),
  RATE_LIMIT_GENERAL_PER_MINUTE: integerEnv('RATE_LIMIT_GENERAL_PER_MINUTE', 1, 100_000, 120),
  // Thư mục lưu tệp đính kèm (tương đối so với nơi chạy server hoặc tuyệt đối). Mặc định: uploads.
  UPLOAD_DIR: z.string().min(1, 'UPLOAD_DIR không được rỗng').default('uploads'),
  RATE_LIMIT_AUTH_PER_MINUTE: integerEnv('RATE_LIMIT_AUTH_PER_MINUTE', 1, 100_000, 10),
})

export type AppConfig = {
  nodeEnv: 'development' | 'test' | 'production'
  host: string
  port: number
  databaseUrl: string
  trustedFrontendOrigins: string[]
  sessionCookie: { name: string; secure: boolean }
  trustProxy: number
  uploadDir: string
  rateLimit: { generalPerMinute: number; authPerMinute: number }
}

export class ConfigError extends Error {
  constructor(problems: string[]) {
    super(`Cấu hình không hợp lệ:\n${problems.map(p => `- ${p}`).join('\n')}`)
    this.name = 'ConfigError'
  }
}

// Cookie production dùng tiền tố __Host- (trình duyệt buộc Secure, Path=/, không Domain).
// Môi trường dev chạy HTTP localhost nên dùng tên và Secure=false riêng; production không chọn được cấu hình này.
// Tên cookie suy ra từ NODE_ENV, không có biến cấu hình riêng để không thể lẫn cấu hình dev vào production.
export function sessionCookieFor(nodeEnv: AppConfig['nodeEnv']): AppConfig['sessionCookie'] {
  return nodeEnv === 'production'
    ? { name: '__Host-teamboard_session', secure: true }
    : { name: 'teamboard_session_dev', secure: false }
}

// Chỉ nhận origin chính xác: scheme://host[:port], không đường dẫn, không dấu / cuối, không wildcard.
// Thông báo lỗi không in giá trị người dùng nhập.
function parseOrigins(raw: string, nodeEnv: AppConfig['nodeEnv']): { origins: string[]; problems: string[] } {
  const origins: string[] = []
  const problems: string[] = []

  const items = raw.split(',').map(item => item.trim()).filter(item => item.length > 0)
  if (items.length === 0) {
    problems.push('TRUSTED_FRONTEND_ORIGINS: cần ít nhất một origin')
  }

  items.forEach((item, index) => {
    const label = `TRUSTED_FRONTEND_ORIGINS: phần tử thứ ${index + 1}`
    let url: URL
    try {
      url = new URL(item)
    } catch {
      problems.push(`${label} không phải URL hợp lệ`)
      return
    }
    if (item.includes('*')) {
      problems.push(`${label} không được chứa wildcard`)
      return
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      problems.push(`${label} phải dùng http hoặc https`)
      return
    }
    if (url.origin !== item) {
      problems.push(`${label} phải đúng dạng scheme://host[:port], không có đường dẫn hoặc dấu / cuối`)
      return
    }
    if (nodeEnv === 'production' && url.protocol !== 'https:') {
      problems.push(`${label} phải dùng https trong production`)
      return
    }
    origins.push(url.origin)
  })

  return { origins, problems }
}

// Hàm thuần: nhận nguồn biến môi trường để test được mà không đụng process.env thật.
export function loadConfig(source: NodeJS.ProcessEnv): AppConfig {
  const result = envSchema.safeParse(source)

  if (!result.success) {
    const problems = result.error.issues.map(issue => {
      const name = issue.path.join('.') || 'env'
      return issue.message.includes(name) ? issue.message : `${name}: ${issue.message}`
    })
    throw new ConfigError(problems)
  }

  const env = result.data

  // Production phải khai báo rõ origin; dev có mặc định là cổng Vite.
  if (env.NODE_ENV === 'production' && !env.TRUSTED_FRONTEND_ORIGINS) {
    throw new ConfigError(['Thiếu TRUSTED_FRONTEND_ORIGINS (bắt buộc trong production)'])
  }
  const { origins, problems } = parseOrigins(env.TRUSTED_FRONTEND_ORIGINS ?? DEFAULT_DEV_ORIGINS, env.NODE_ENV)
  if (problems.length > 0) {
    throw new ConfigError(problems)
  }

  return {
    nodeEnv: env.NODE_ENV,
    host: env.HOST,
    port: env.PORT,
    databaseUrl: env.DATABASE_URL,
    trustedFrontendOrigins: origins,
    sessionCookie: sessionCookieFor(env.NODE_ENV),
    trustProxy: env.TRUST_PROXY,
    uploadDir: env.UPLOAD_DIR,
    rateLimit: {
      generalPerMinute: env.RATE_LIMIT_GENERAL_PER_MINUTE,
      authPerMinute: env.RATE_LIMIT_AUTH_PER_MINUTE,
    },
  }
}
