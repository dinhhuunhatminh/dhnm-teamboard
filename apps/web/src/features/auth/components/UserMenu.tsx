import { LogOut } from 'lucide-react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { NotificationBell } from '@/features/notifications/NotificationBell'
import { useLogout, useSession } from '../hooks'

// Hiện người đang đăng nhập và nút đăng xuất. Chỉ xóa trạng thái đăng nhập khi server xác nhận;
// mất mạng thì vẫn đang đăng nhập và người dùng được báo rõ.
export function UserMenu() {
  const session = useSession()
  const logout = useLogout()

  if (!session.data) return null

  return (
    <div className="flex flex-wrap items-center gap-3">
      <NotificationBell />
      <Link
        to="/account"
        className="max-w-48 truncate text-sm text-muted-foreground underline-offset-4 hover:underline"
        title={session.data.user.email}
        aria-label={`Tài khoản của ${session.data.user.email}`}
      >
        <span className="hidden sm:inline">{session.data.user.email}</span>
        <span className="sm:hidden">Tài khoản</span>
      </Link>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={logout.isPending}
        onClick={() => {
          if (!logout.isPending) logout.mutate()
        }}
      >
        <LogOut aria-hidden="true" />
        Đăng xuất
      </Button>
      {logout.isError && (
        <p role="alert" className="text-sm text-destructive">
          Không đăng xuất được. Hãy thử lại.
        </p>
      )}
    </div>
  )
}
