import { z } from 'zod'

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
})

export type AppConfig = {
  nodeEnv: 'development' | 'test' | 'production'
  host: string
  port: number
  databaseUrl: string
}

export class ConfigError extends Error {
  constructor(problems: string[]) {
    super(`Cấu hình không hợp lệ:\n${problems.map(p => `- ${p}`).join('\n')}`)
    this.name = 'ConfigError'
  }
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
  return {
    nodeEnv: env.NODE_ENV,
    host: env.HOST,
    port: env.PORT,
    databaseUrl: env.DATABASE_URL,
  }
}
