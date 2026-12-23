import type { SessionBootstrap, UserPublic } from '@teamboard/contracts'
import { apiFetch } from '@/lib/api/client'
import { isApiError } from '@/lib/api/errors'

// Hình dạng công khai (docs/API.md mục 3) khai báo ở packages/contracts; re-export để các nơi khác import từ đây như cũ.
export type { SessionBootstrap, UserPublic }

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

export function changePassword(
  input: { currentPassword: string; newPassword: string },
  csrfToken: string | undefined,
): Promise<void> {
  return apiFetch('/auth/change-password', { method: 'POST', body: input, csrfToken })
}

export function logoutEverywhere(csrfToken: string | undefined): Promise<void> {
  return apiFetch('/auth/logout-all', { method: 'POST', body: {}, csrfToken })
}
