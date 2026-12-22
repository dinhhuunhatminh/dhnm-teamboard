import { apiFetch } from '@/lib/api/client'
import { isApiError } from '@/lib/api/errors'

// Hình dạng công khai theo docs/API.md mục 3. Khi packages/contracts có schema dùng chung sẽ chuyển sang đó.
export type UserPublic = { id: string; email: string; createdAt: string }
export type SessionBootstrap = { user: UserPublic; csrfToken: string; expiresAt: string }

// Query key có tiền tố 'auth' để dọn dữ liệu riêng tư mà vẫn giữ trạng thái phiên (xem resetPrivateState).
export const authKeys = {
  session: ['auth', 'session'] as const,
}

// 401 nghĩa là "chưa đăng nhập": đó là một trạng thái bình thường nên trả null, không phải lỗi.
// Mọi lỗi khác (mất mạng, 5xx) vẫn được ném để giao diện KHÔNG nhầm với việc bị đăng xuất.
export async function fetchSession(signal?: AbortSignal): Promise<SessionBootstrap | null> {
  try {
    return await apiFetch<SessionBootstrap>('/auth/session', { signal })
  } catch (error) {
    if (isApiError(error, 'AUTH_REQUIRED')) return null
    throw error
  }
}

export function login(input: { email: string; password: string }): Promise<SessionBootstrap> {
  return apiFetch<SessionBootstrap>('/auth/login', { method: 'POST', body: input })
}

export function register(input: { email: string; password: string }): Promise<UserPublic> {
  return apiFetch<UserPublic>('/auth/register', { method: 'POST', body: input })
}

export function logout(csrfToken: string): Promise<void> {
  return apiFetch('/auth/logout', { method: 'POST', body: {}, csrfToken })
}
