import { Navigate, Outlet, useLocation } from 'react-router'
import { ErrorState } from '@/components/feedback/ErrorState'
import { LoadingState } from '@/components/feedback/LoadingState'
import { useSession } from '../hooks'

// Chặn các trang riêng tư. Đây chỉ là tiện ích cho người dùng; quyền thật do backend kiểm ở mỗi request.
export function RequireAuth() {
  const session = useSession()
  const location = useLocation()

  if (session.isPending) {
    return (
      <div className="mx-auto max-w-md p-8">
        <LoadingState message="Đang kiểm tra phiên đăng nhập…" />
      </div>
    )
  }

  // Lỗi mạng/5xx KHÔNG được coi là đăng xuất: hiện lỗi cho người dùng thử lại, không đẩy về trang đăng nhập.
  if (session.isError) {
    return (
      <div className="mx-auto max-w-md p-8">
        <ErrorState
          title="Không kiểm tra được phiên đăng nhập"
          description="Chưa kết nối được máy chủ. Hãy kiểm tra mạng rồi thử lại."
          onRetry={() => void session.refetch()}
        />
      </div>
    )
  }

  if (!session.data) {
    // Nhớ trang định vào bằng state của router (không đưa lên URL) để quay lại sau khi đăng nhập.
    const from = `${location.pathname}${location.search}${location.hash}`
    return <Navigate to="/login" replace state={{ from }} />
  }

  return <Outlet />
}
