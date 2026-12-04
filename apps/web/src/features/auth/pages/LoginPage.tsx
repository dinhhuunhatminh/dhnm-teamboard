import { useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { TextField } from '../components/TextField'
import { loginSchema, type LoginInput, type LoginOutput } from '../schemas'

export function LoginPage() {
  const [validated, setValidated] = useState(false)
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginInput, unknown, LoginOutput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  })

  // Chưa có API đăng nhập (chặng 4). Chỉ xác nhận dữ liệu hợp lệ, không giả vờ đã đăng nhập.
  function onSubmit() {
    setValidated(true)
  }

  return (
    <section className="space-y-6" aria-labelledby="login-heading">
      <div className="space-y-2">
        <h1 id="login-heading" className="text-2xl font-semibold tracking-tight">Đăng nhập</h1>
        <p className="text-muted-foreground">Truy cập không gian làm việc của bạn.</p>
      </div>

      <form
        noValidate
        className="space-y-4"
        onSubmit={handleSubmit(onSubmit)}
        onChange={() => setValidated(false)}
      >
        <TextField
          id="login-email"
          label="Email"
          type="email"
          autoComplete="email"
          error={errors.email?.message}
          {...register('email')}
        />
        <TextField
          id="login-password"
          label="Mật khẩu"
          type="password"
          autoComplete="current-password"
          error={errors.password?.message}
          {...register('password')}
        />
        <Button type="submit" className="w-full">Đăng nhập</Button>
        {validated && (
          <p role="status" className="text-sm text-muted-foreground">
            Dữ liệu hợp lệ. Chưa kết nối API nên chưa đăng nhập thật.
          </p>
        )}
      </form>

      <p className="text-sm text-muted-foreground">
        Chưa có tài khoản?{' '}
        <Link to="/register" className="font-medium text-foreground underline underline-offset-4">
          Tạo tài khoản
        </Link>
      </p>
    </section>
  )
}
