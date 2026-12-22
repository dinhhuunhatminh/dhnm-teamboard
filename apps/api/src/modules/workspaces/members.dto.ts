import type { Member } from '@teamboard/contracts'
import type { MemberRow } from './members.repository.js'

// Chỉ id và email của người dùng: không passwordHash, không ngày tạo tài khoản (docs/API.md mục 3).
export function toMember(row: MemberRow): Member {
  return {
    workspaceId: row.workspaceId,
    user: { id: row.userId, email: row.email },
    role: row.role,
    joinedAt: row.joinedAt.toISOString(),
  }
}
