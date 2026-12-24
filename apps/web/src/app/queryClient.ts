import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query'
import { authKeys } from '@/features/auth/api'
import { resetPrivateState } from '@/features/auth/privateState'
import { isApiError } from '@/lib/api/errors'

// Quy tắc phản hồi lỗi chung theo docs/API.md mục 12, áp cho MỌI query/mutation:
// - AUTH_REQUIRED (phiên hết hạn hoặc bị hủy): xóa dữ liệu riêng tư, guard sẽ đưa về trang đăng nhập;
// - CSRF_INVALID: tải lại phiên để lấy CSRF token mới, nhưng KHÔNG tự gửi lại thao tác vừa bị từ chối.
// Lỗi mạng/5xx không đụng tới trạng thái đăng nhập: mất mạng không phải là đăng xuất.
export function createAppQueryClient(): QueryClient {
  function handleError(error: unknown) {
    if (isApiError(error, 'AUTH_REQUIRED')) {
      resetPrivateState(queryClient)
    } else if (isApiError(error, 'CSRF_INVALID')) {
      void queryClient.invalidateQueries({ queryKey: authKeys.session })
    }
  }

  const queryClient: QueryClient = new QueryClient({
    queryCache: new QueryCache({ onError: handleError }),
    mutationCache: new MutationCache({ onError: handleError }),
    defaultOptions: {
      // Không tự thử lại mặc định; từng query tự quyết (xem useSession).
      // networkMode 'always': trình duyệt báo mất mạng thì vẫn gọi và nhận lỗi ngay. Mặc định của thư viện là XẾP HÀNG
      // rồi tự gửi khi có mạng, khiến nút quay mãi không báo gì và thao tác ghi bắn đi vào lúc người dùng không ngờ.
      queries: { retry: false, networkMode: 'always' },
      // Không bao giờ tự thử lại thao tác ghi: kết quả có thể đã được áp dụng (docs/TRANSACTION.md mục 2.3).
      mutations: { retry: false, networkMode: 'always' },
    },
  })
  return queryClient
}
