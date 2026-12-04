import type { Session, User } from '../../db/schema/index.js'

// Hình dạng công khai theo docs/API.md mục 3. Chỉ chọn field cho phép; không bao giờ trả
// passwordHash, tokenHash hay token cookie, kể cả khi dòng database có sẵn.
export type UserPublic = { id: string; email: string; createdAt: string }

export function toUserPublic(user: User): UserPublic {
  return { id: user.id, email: user.email, createdAt: user.createdAt.toISOString() }
}

// Dữ liệu frontend cần khi khởi động hoặc sau đăng nhập (docs/API.md mục 2). csrfToken chỉ xuất hiện ở đây.
export type SessionBootstrap = { user: UserPublic; csrfToken: string; expiresAt: string }

export function toSessionBootstrap(user: User, session: Session): SessionBootstrap {
  return {
    user: toUserPublic(user),
    csrfToken: session.csrfToken,
    expiresAt: session.expiresAt.toISOString(),
  }
}
