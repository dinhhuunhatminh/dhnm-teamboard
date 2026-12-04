import { useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { TextField } from '../components/TextField'
import { registerSchema, type RegisterInput, type RegisterOutput } from '../schemas'

export function RegisterPage() {
  const [validated, setValidated] = useState(false)
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<RegisterInput, unknown, RegisterOutput>({
    resolver: zodResolver(registerSchema),
    defaultValues: { email: '', password: '', confirmPassword: '' },
  })

  // Chưa có API đăng ký (chặng 4). Chỉ xác nhận dữ liệu hợp lệ, không tạo tài khoản.
  function onSubmit() {
    setValidated(true)
  }

  return (
    <section className="space-y-6" aria-labelledby="register-heading">
      <div className="space-y-2">
        <h1 id="register-heading" className="text-2xl font-semibold tracking-tight">Tạo tài khoản</h1>
        <p className="text-muted-foreground">Bắt đầu làm việc cùng nhóm trên TeamBoard.</p>
      </div>

      <form
        noValidate
        className="space-y-4"
        onSubmit={handleSubmit(onSubmit)}
        onChange={() => setValidated(false)}
      >
        <TextField
          id="register-email"
          label="Email"
          type="email"
          autoComplete="email"
          error={errors.email?.message}
          {...register('email')}
        />
        <TextField
          id="register-password"
          label="Mật khẩu (8–128 ký tự)"
          type="password"
          autoComplete="new-password"
          error={errors.password?.message}
          {...register('password')}
        />
        <TextField
          id="register-confirm-password"
          label="Nhập lại mật khẩu"
          type="password"
          autoComplete="new-password"
          error={errors.confirmPassword?.message}
          {...register('confirmPassword')}
        />
        <Button type="submit" className="w-full">Tạo tài khoản</Button>
        {validated && (
          <p role="status" className="text-sm text-muted-foreground">
            Dữ liệu hợp lệ. Chưa kết nối API nên chưa tạo tài khoản thật.
          </p>
        )}
      </form>

      <p className="text-sm text-muted-foreground">
        Đã có tài khoản?{' '}
        <Link to="/login" className="font-medium text-foreground underline underline-offset-4">
          Đăng nhập
        </Link>
      </p>
    </section>
  )
}
