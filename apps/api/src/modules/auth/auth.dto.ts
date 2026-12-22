import type { SessionBootstrap, UserPublic } from '@teamboard/contracts'
import type { Session, User } from '../../db/schema/index.js'

// Hình dạng công khai (UserPublic, SessionBootstrap) khai báo ở packages/contracts theo docs/API.md mục 3.
// Hàm dưới đây chỉ chọn field cho phép; không bao giờ trả passwordHash, tokenHash hay token cookie,
// kể cả khi dòng database có sẵn.
export function toUserPublic(user: User): UserPublic {
  return { id: user.id, email: user.email, createdAt: user.createdAt.toISOString() }
}

export function toSessionBootstrap(user: User, session: Session): SessionBootstrap {
  return {
    user: toUserPublic(user),
    csrfToken: session.csrfToken,
    expiresAt: session.expiresAt.toISOString(),
  }
}
