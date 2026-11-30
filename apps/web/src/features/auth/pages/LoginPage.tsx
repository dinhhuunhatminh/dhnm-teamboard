import { Link } from 'react-router'
import { Button } from '@/components/ui/button'

export function LoginPage() {
  return (
    <section className="space-y-4" aria-labelledby="login-heading">
      <h1 id="login-heading" className="text-2xl font-semibold tracking-tight">Đăng nhập</h1>
      <p className="text-muted-foreground">Truy cập không gian làm việc của bạn.</p>
      <div className="flex flex-wrap gap-3">
        <Button asChild>
          <Link to="/register">Tạo tài khoản</Link>
        </Button>
        <Button asChild variant="outline">
          <Link to="/workspaces">Về danh sách workspace</Link>
        </Button>
      </div>
    </section>
  )
}
