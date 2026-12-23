import { randomUUID } from 'node:crypto'
import { and, eq, gt, ne, sql } from 'drizzle-orm'
import type { DbExecutor } from '../../db/client.js'
import { sessions, users, type Session, type User } from '../../db/schema/index.js'
import { EmailTakenError } from './auth.errors.js'

// Hạn tuyệt đối của phiên (docs/THIET-KE.md mục 8.3): 7 ngày từ lúc tạo, chưa có sliding expiration.
export const SESSION_TTL_DAYS = 7

const UNIQUE_VIOLATION = '23505'
const USERS_EMAIL_UNIQUE = 'users_email_unique'

// Drizzle có thể bọc lỗi của pg trong lỗi khác (đặt lỗi gốc ở .cause), nên tìm cả hai chỗ.
function postgresError(error: unknown): { code?: string; constraint?: string } {
  const candidates = [error, (error as { cause?: unknown } | null)?.cause]
  for (const candidate of candidates) {
    if (candidate && typeof candidate === 'object' && 'code' in candidate) {
      return candidate as { code?: string; constraint?: string }
    }
  }
  return {}
}

// email PHẢI đã chuẩn hóa (trim + chữ thường) ở tầng API; CHECK của database chặn nếu sai.
// Trùng email do UNIQUE chặn, không dựa vào SELECT kiểm trước nên hai request đồng thời vẫn đúng.
export async function createUser(
  db: DbExecutor,
  input: { email: string; passwordHash: string },
): Promise<User> {
  try {
    const [user] = await db
      .insert(users)
      .values({ id: randomUUID(), email: input.email, passwordHash: input.passwordHash })
      .returning()
    return user!
  } catch (error) {
    const { code, constraint } = postgresError(error)
    if (code === UNIQUE_VIOLATION && constraint === USERS_EMAIL_UNIQUE) {
      throw new EmailTakenError()
    }
    // Lỗi khác (CHECK sai, mất kết nối...) giữ nguyên, không biến thành "email đã tồn tại".
    throw error
  }
}

export async function findUserByEmail(db: DbExecutor, email: string): Promise<User | null> {
  const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1)
  return user ?? null
}

// created_at và expires_at cùng lấy từ now() của database trong một câu lệnh nên luôn lệch đúng 7 ngày,
// không phụ thuộc đồng hồ của máy chạy Node.
export async function createSession(
  db: DbExecutor,
  input: { userId: string; tokenHash: string; csrfToken: string },
): Promise<Session> {
  const [session] = await db
    .insert(sessions)
    .values({
      id: randomUUID(),
      userId: input.userId,
      tokenHash: input.tokenHash,
      csrfToken: input.csrfToken,
      createdAt: sql`now()`,
      expiresAt: sql`now() + make_interval(days => ${SESSION_TTL_DAYS})`,
    })
    .returning()
  return session!
}

// Tìm phiên còn hiệu lực theo hash token trong cookie, kèm user. Hết hạn được kiểm bằng đồng hồ
// database (clock_timestamp, không phải now() vốn cố định theo transaction) ngay trong truy vấn:
// phiên quá hạn bị từ chối dù chưa có job dọn (docs/DU-LIEU.md mục 6.3).
export async function findActiveSession(
  db: DbExecutor,
  tokenHash: string,
): Promise<{ session: Session; user: User } | null> {
  const [row] = await db
    .select({ session: sessions, user: users })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, sql`clock_timestamp()`)))
    .limit(1)
  return row ?? null
}

// Logout: xóa đúng phiên của thiết bị hiện tại. Trả false nếu phiên không còn (đã logout hoặc đã dọn).
export async function deleteSession(db: DbExecutor, tokenHash: string): Promise<boolean> {
  const deleted = await db
    .delete(sessions)
    .where(eq(sessions.tokenHash, tokenHash))
    .returning({ id: sessions.id })
  return deleted.length > 0
}

// Đổi hash mật khẩu. Chỉ cập nhật khi hash hiện tại còn đúng bằng hash đã dùng để xác minh: nếu có đổi mật khẩu
// đồng thời ở nơi khác thì không ghi đè (trả false).
export async function updatePasswordHash(
  db: DbExecutor,
  input: { userId: string; expectedHash: string; newHash: string },
): Promise<boolean> {
  const rows = await db
    .update(users)
    .set({ passwordHash: input.newHash })
    .where(and(eq(users.id, input.userId), eq(users.passwordHash, input.expectedHash)))
    .returning({ id: users.id })
  return rows.length === 1
}

// Hủy các phiên của một tài khoản: tất cả, hoặc tất cả trừ phiên đang dùng (keepTokenHash).
export async function deleteSessionsOfUser(
  db: DbExecutor,
  userId: string,
  options: { keepTokenHash?: string } = {},
): Promise<number> {
  const where = options.keepTokenHash
    ? and(eq(sessions.userId, userId), ne(sessions.tokenHash, options.keepTokenHash))
    : eq(sessions.userId, userId)
  const rows = await db.delete(sessions).where(where).returning({ id: sessions.id })
  return rows.length
}
