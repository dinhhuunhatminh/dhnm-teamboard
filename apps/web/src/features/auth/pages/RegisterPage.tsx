import { Link } from 'react-router'
import { Button } from '@/components/ui/button'

export function RegisterPage() {
  return (
    <section className="space-y-4" aria-labelledby="register-heading">
      <h1 id="register-heading" className="text-2xl font-semibold tracking-tight">Tạo tài khoản</h1>
      <p className="text-muted-foreground">Bắt đầu làm việc cùng nhóm trên TeamBoard.</p>
      <Button asChild variant="outline">
        <Link to="/login">Về đăng nhập</Link>
      </Button>
    </section>
  )
}
