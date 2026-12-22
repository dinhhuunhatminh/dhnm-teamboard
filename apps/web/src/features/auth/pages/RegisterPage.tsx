import { zodResolver } from '@hookform/resolvers/zod'
import { useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, useLocation, useNavigate } from 'react-router'
import { Button } from '@/components/ui/button'
import { isApiError } from '@/lib/api/errors'
import { TextField } from '../components/TextField'
import { describeAuthError } from '../errorMessages'
import { useRegister } from '../hooks'
import { registerSchema, type RegisterInput, type RegisterOutput } from '../schemas'

export function RegisterPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const registerMutation = useRegister()
  const [formError, setFormError] = useState<string | null>(null)

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<RegisterInput, unknown, RegisterOutput>({
    resolver: zodResolver(registerSchema),
    defaultValues: { email: '', password: '', confirmPassword: '' },
  })

  // Cờ đổi ngay lập tức (state của React chỉ cập nhật sau khi render lại) để nhiều lần submit liên tiếp chỉ gửi
  // một request: tạo tài khoản hai lần sẽ cho lần hai nhận EMAIL_TAKEN gây hiểu nhầm.
  const inFlight = useRef(false)

  async function onSubmit(values: RegisterOutput) {
    if (inFlight.current) return
    inFlight.current = true
    setFormError(null)

    try {
      // confirmPassword chỉ để người dùng nhập lại, không gửi lên API.
      await registerMutation.mutateAsync({ email: values.email, password: values.password })
      // Đăng ký chưa tạo phiên: chuyển sang đăng nhập, điền sẵn email và báo thành công.
      // Giữ nguyên trang người dùng định vào (ví dụ trang nhận lời mời) để sau khi đăng nhập quay lại đúng đó.
      // LoginPage vẫn lọc qua safeReturnPath nên giá trị lạ không thành chuyển hướng ra ngoài.
      const from = (location.state as { from?: unknown } | null)?.from
      navigate('/login', { replace: true, state: { registeredEmail: values.email, from } })
    } catch (error) {
      // Giữ nguyên nội dung form để người dùng sửa và gửi lại.
      if (isApiError(error, 'EMAIL_TAKEN')) {
        setError('email', { message: 'Email này đã được đăng ký.' }, { shouldFocus: true })
        return
      }
      if (isApiError(error, 'VALIDATION_ERROR')) {
        let placed = false
        for (const field of error.fields) {
          if (field.path === 'email' || field.path === 'password') {
            setError(field.path, { message: field.message })
            placed = true
          }
        }
        if (!placed) setFormError('Dữ liệu không hợp lệ. Vui lòng kiểm tra lại.')
        return
      }
      setFormError(describeAuthError(error, 'register'))
    } finally {
      inFlight.current = false
    }
  }

  const pending = registerMutation.isPending

  return (
    <section className="space-y-6" aria-labelledby="register-heading">
      <div className="space-y-2">
        <h1 id="register-heading" className="text-2xl font-semibold tracking-tight">Tạo tài khoản</h1>
        <p className="text-muted-foreground">Bắt đầu làm việc cùng nhóm trên TeamBoard.</p>
      </div>

      <form noValidate className="space-y-4" aria-busy={pending} onSubmit={handleSubmit(onSubmit)}>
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
        {formError && (
          <p role="alert" className="text-sm text-destructive">
            {formError}
          </p>
        )}
        <Button type="submit" className="w-full" disabled={pending}>
          {pending ? 'Đang tạo tài khoản…' : 'Tạo tài khoản'}
        </Button>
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
