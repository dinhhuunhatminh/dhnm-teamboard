import { Bell } from 'lucide-react'
import { Link } from 'react-router'
import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { useUnreadCount } from './hooks'

// Chuông trên thanh đầu trang: số thông báo chưa đọc (tối đa 99+) và đường tới trang Thông báo.
export function NotificationBell() {
  const unread = useUnreadCount()
  const count = unread.data ?? 0
  return (
    <Link
      to="/notifications"
      className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'relative')}
      aria-label={count > 0 ? `Thông báo, ${count} chưa đọc` : 'Thông báo'}
    >
      <Bell aria-hidden="true" />
      {count > 0 && (
        <span
          aria-hidden="true"
          className="ml-1 inline-flex min-w-5 items-center justify-center rounded-full bg-destructive px-1 text-xs font-medium text-white"
        >
          {count > 99 ? '99+' : count}
        </span>
      )}
    </Link>
  )
}
