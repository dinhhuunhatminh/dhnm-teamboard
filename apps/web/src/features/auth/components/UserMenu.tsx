import { LogOut } from 'lucide-react'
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
    <div className="flex items-center gap-3">
      <NotificationBell />
      <span className="hidden max-w-48 truncate text-sm text-muted-foreground sm:inline" title={session.data.user.email}>
        {session.data.user.email}
      </span>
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
