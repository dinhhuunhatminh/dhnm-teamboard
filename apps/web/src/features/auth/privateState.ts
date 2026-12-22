import type { QueryClient } from '@tanstack/react-query'
import { authKeys } from './api'

// Xóa mọi dữ liệu riêng tư trong cache và đặt trạng thái phiên về "chưa đăng nhập".
// Gọi khi logout, khi phiên hết hạn (401) và khi tab khác logout (docs/API.md mục 12): người dùng kế tiếp
// dùng cùng trình duyệt không được thấy dữ liệu của người trước.
export function resetPrivateState(queryClient: QueryClient): void {
  void queryClient.cancelQueries()
  // Giữ query 'auth' (đang được giao diện theo dõi); mọi thứ khác (workspace, project, task...) bị xóa.
  queryClient.removeQueries({ predicate: query => query.queryKey[0] !== 'auth' })
  queryClient.setQueryData(authKeys.session, null)
}
