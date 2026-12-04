import type { Db } from '../../db/client.js'
import type { Session, User } from '../../db/schema/index.js'
import { ApiError } from '../../lib/api-error.js'
import { hashPassword, verifyPasswordOrDummy } from '../../security/password.js'
import { generateCsrfToken, generateSessionToken } from '../../security/tokens.js'
import { EmailTakenError } from './auth.errors.js'
import { createSession, createUser, deleteSession, findUserByEmail } from './auth.repository.js'
import type { LoginBody, RegisterBody } from './auth.schemas.js'

// Đăng ký: băm mật khẩu TRƯỚC khi chạm database (scrypt chậm, không được giữ kết nối/khóa trong lúc băm).
// Trùng email do UNIQUE chặn nên hai request đồng thời vẫn đúng. Chưa tự tạo phiên (docs/API.md mục 7).
export async function registerUser(db: Db, input: RegisterBody): Promise<User> {
  const passwordHash = await hashPassword(input.password)
  try {
    return await createUser(db, { email: input.email, passwordHash })
  } catch (error) {
    if (error instanceof EmailTakenError) {
      throw new ApiError('EMAIL_TAKEN')
    }
    throw error
  }
}

export type LoginResult = {
  user: User
  session: Session
  // Token gốc để đặt vào cookie. Database chỉ giữ SHA-256 của nó và không thể đọc ngược.
  token: string
}

// Đăng nhập theo docs/TRANSACTION.md mục 7:
// 1) Xác minh mật khẩu NGOÀI transaction. Email không tồn tại vẫn tốn một lần băm (hash giả) và trả
//    đúng cùng lỗi với sai mật khẩu, để không dò được email nào có tài khoản.
// 2) Mở transaction, đọc lại user và so hash còn khớp, rồi mới tạo phiên.
export async function loginUser(db: Db, input: LoginBody): Promise<LoginResult> {
  const user = await findUserByEmail(db, input.email)
  const passwordOk = await verifyPasswordOrDummy(input.password, user?.passwordHash ?? null)

  if (!user || !passwordOk) {
    throw new ApiError('INVALID_CREDENTIALS')
  }

  const { token, tokenHash } = generateSessionToken()
  const csrfToken = generateCsrfToken()

  return db.transaction(async tx => {
    const current = await findUserByEmail(tx, input.email)
    // Hash đổi giữa hai bước (ví dụ đổi mật khẩu sau này) thì kết quả xác minh đã cũ, không cấp phiên.
    if (!current || current.passwordHash !== user.passwordHash) {
      throw new ApiError('INVALID_CREDENTIALS')
    }
    const session = await createSession(tx, { userId: current.id, tokenHash, csrfToken })
    return { user: current, session, token }
  })
}

// Logout xóa đúng phiên của thiết bị hiện tại. Phiên đã mất giữa chừng (logout song song) không phải lỗi.
export async function logoutSession(db: Db, tokenHash: string): Promise<void> {
  await deleteSession(db, tokenHash)
}
