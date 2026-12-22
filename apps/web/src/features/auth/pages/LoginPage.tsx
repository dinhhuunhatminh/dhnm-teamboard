import { useQueryClient } from '@tanstack/react-query'
import { zodResolver } from '@hookform/resolvers/zod'
import { useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, useLocation, useNavigate } from 'react-router'
import { Button } from '@/components/ui/button'
import { isApiError } from '@/lib/api/errors'
import { TextField } from '../components/TextField'
import { describeAuthError } from '../errorMessages'
import { sessionQueryOptions, useLogin } from '../hooks'
import { safeReturnPath } from '../returnPath'
import { loginSchema, type LoginInput, type LoginOutput } from '../schemas'

type LocationState = { from?: unknown; registeredEmail?: unknown } | null

export function LoginPage() {
  const location = useLocation()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const loginMutation = useLogin()
  const [formError, setFormError] = useState<string | null>(null)

  // state do ứng dụng tự đặt (RequireAuth: trang định vào; RegisterPage: email vừa đăng ký), không đọc từ URL.
  const state = location.state as LocationState
  const registeredEmail = typeof state?.registeredEmail === 'string' ? state.registeredEmail : undefined

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<LoginInput, unknown, LoginOutput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: registeredEmail ?? '', password: '' },
  })

  // Cờ đổi NGAY LẬP TỨC (khác state của React chỉ cập nhật sau khi render lại) để nhiều lần submit liên tiếp
  // trong cùng một nhịp (Enter nhiều lần, bấm nhanh) chỉ gửi đúng một request.
  const inFlight = useRef(false)

  async function onSubmit(values: LoginOutput) {
    if (inFlight.current) return
    inFlight.current = true
    setFormError(null)

    try {
      await loginMutation.mutateAsync(values)
      navigate(safeReturnPath(state?.from), { replace: true })
    } catch (error) {
      // Giữ nguyên nội dung form (RHF không xóa khi lỗi) để người dùng sửa và gửi lại.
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
      if (isApiError(error, 'ALREADY_AUTHENTICATED')) {
        // Phiên đã có sẵn (ví dụ đăng nhập ở tab khác): tải lại phiên để GuestOnly đưa người dùng đi tiếp.
        // staleTime 0 để luôn hỏi server, không dùng bản "chưa đăng nhập" còn mới trong cache.
        void queryClient.fetchQuery({ ...sessionQueryOptions, staleTime: 0 }).catch(() => {})
      }
      setFormError(describeAuthError(error, 'login'))
    } finally {
      inFlight.current = false
    }
  }

  const pending = loginMutation.isPending

  return (
    <section className="space-y-6" aria-labelledby="login-heading">
      <div className="space-y-2">
        <h1 id="login-heading" className="text-2xl font-semibold tracking-tight">Đăng nhập</h1>
        <p className="text-muted-foreground">Truy cập không gian làm việc của bạn.</p>
      </div>

      {registeredEmail && (
        <p role="status" className="rounded-md border bg-muted/50 p-3 text-sm">
          Tạo tài khoản thành công. Hãy đăng nhập để bắt đầu.
        </p>
      )}

      <form noValidate className="space-y-4" aria-busy={pending} onSubmit={handleSubmit(onSubmit)}>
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
        {formError && (
          <p role="alert" className="text-sm text-destructive">
            {formError}
          </p>
        )}
        <Button type="submit" className="w-full" disabled={pending}>
          {pending ? 'Đang đăng nhập…' : 'Đăng nhập'}
        </Button>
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
