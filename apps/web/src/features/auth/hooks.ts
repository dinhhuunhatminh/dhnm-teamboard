import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { isApiError, NetworkError, TimeoutError } from '@/lib/api/errors'
import { authKeys, changePassword, fetchSession, login, logout, logoutEverywhere, register, type SessionBootstrap } from './api'
import { createAuthChannel } from './authChannel'
import { resetPrivateState } from './privateState'

// Ai đang đăng nhập: data = null là chưa đăng nhập, data = SessionBootstrap là đã đăng nhập.
// Giữ trong RAM (cache của React Query), không lưu ra ổ đĩa. Reload trang thì hỏi lại server.
export const sessionQueryOptions = queryOptions({
  queryKey: authKeys.session,
  queryFn: ({ signal }) => fetchSession(signal),
  // Phiên có thể hết hạn hoặc bị hủy ở nơi khác; hỏi lại khi quay lại tab nếu dữ liệu đã quá 30 giây.
  staleTime: 30_000,
  // Chỉ thử lại lỗi mạng/timeout (GET an toàn để lặp). Lỗi từ server (5xx) hiện ra để người dùng quyết định.
  retry: (failureCount: number, error: Error) =>
    (error instanceof NetworkError || error instanceof TimeoutError) && failureCount < 2,
})

export function useSession() {
  return useQuery(sessionQueryOptions)
}

export function useLogin() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: login,
    // Đặt luôn kết quả vào cache để không cần gọi thêm /session sau đăng nhập.
    onSuccess: (session: SessionBootstrap) => {
      queryClient.setQueryData(authKeys.session, session)
    },
  })
}

export function useRegister() {
  // Đăng ký chưa tạo phiên (docs/API.md mục 7): người dùng phải đăng nhập sau đó.
  return useMutation({ mutationFn: register })
}

export function useLogout() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async () => {
      const session = queryClient.getQueryData<SessionBootstrap | null>(authKeys.session)
      if (!session) return
      await logout(session.csrfToken)
    },
    onSuccess: () => {
      // Dọn trước, báo tab khác sau. Chỉ dọn khi server xác nhận: mất mạng thì vẫn đang đăng nhập.
      resetPrivateState(queryClient)
      const channel = createAuthChannel(() => {})
      channel.postLogout()
      channel.close()
    },
    onError: error => {
      // Phiên đã mất sẵn ở server: kết quả mong muốn đã đạt, coi như đã đăng xuất.
      if (isApiError(error, 'AUTH_REQUIRED')) resetPrivateState(queryClient)
    },
  })
}

function csrfOf(queryClient: ReturnType<typeof useQueryClient>): string | undefined {
  return queryClient.getQueryData<SessionBootstrap | null>(authKeys.session)?.csrfToken
}

export function useChangePassword() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { currentPassword: string; newPassword: string }) => changePassword(input, csrfOf(queryClient)),
  })
}

// Đăng xuất mọi thiết bị: như logout thường (chỉ dọn khi server xác nhận, báo các tab khác).
export function useLogoutEverywhere() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => logoutEverywhere(csrfOf(queryClient)),
    onSuccess: () => {
      resetPrivateState(queryClient)
      const channel = createAuthChannel(() => {})
      channel.postLogout()
      channel.close()
    },
    onError: error => {
      if (isApiError(error, 'AUTH_REQUIRED')) resetPrivateState(queryClient)
    },
  })
}
