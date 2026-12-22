import { Navigate, Outlet, useLocation } from 'react-router'
import { LoadingState } from '@/components/feedback/LoadingState'
import { useSession } from '../hooks'
import { safeReturnPath } from '../returnPath'

// Trang đăng nhập/đăng ký chỉ dành cho người chưa đăng nhập. Đã có phiên thì đi tiếp, không để họ gửi login
// rồi nhận 409 ALREADY_AUTHENTICATED (docs/TRANSACTION.md mục 7).
export function GuestOnly() {
  const session = useSession()
  const location = useLocation()

  if (session.isPending) {
    return (
      <div className="mx-auto max-w-md p-8">
        <LoadingState message="Đang kiểm tra phiên đăng nhập…" />
      </div>
    )
  }

  // Lỗi mạng khi kiểm phiên: vẫn cho hiện form, người dùng có thể thử đăng nhập và nhận thông báo lỗi rõ ràng.
  if (session.data) {
    const from = (location.state as { from?: unknown } | null)?.from
    return <Navigate to={safeReturnPath(from)} replace />
  }

  return <Outlet />
}
