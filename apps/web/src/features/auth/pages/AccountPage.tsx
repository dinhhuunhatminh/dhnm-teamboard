import { zodResolver } from '@hookform/resolvers/zod'
import { useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import { isApiError } from '@/lib/api/errors'
import { TextField } from '../components/TextField'
import { describeAccountError } from '../errorMessages'
import { useChangePassword, useLogoutEverywhere, useSession } from '../hooks'
import { changePasswordFormSchema, type ChangePasswordFormInput, type ChangePasswordFormOutput } from '../schemas'

const EMPTY: ChangePasswordFormInput = { currentPassword: '', newPassword: '', confirmNewPassword: '' }

export function AccountPage() {
  const session = useSession()
  const change = useChangePassword()
  const logoutAll = useLogoutEverywhere()
  const [formError, setFormError] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const inFlight = useRef(false)

  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors },
  } = useForm<ChangePasswordFormInput, unknown, ChangePasswordFormOutput>({
    resolver: zodResolver(changePasswordFormSchema),
    defaultValues: EMPTY,
  })

  async function onSubmit(values: ChangePasswordFormOutput) {
    if (inFlight.current) return
    inFlight.current = true
    setFormError(null)
    setDone(false)
    try {
      await change.mutateAsync({ currentPassword: values.currentPassword, newPassword: values.newPassword })
      // Xóa mọi ô: mật khẩu không nằm lại trên màn hình sau khi dùng xong.
      reset(EMPTY)
      setDone(true)
    } catch (error) {
      if (isApiError(error, 'CURRENT_PASSWORD_INVALID')) {
        setError('currentPassword', { message: 'Mật khẩu hiện tại không đúng.' })
      } else if (isApiError(error, 'VALIDATION_ERROR')) {
        setFormError('Dữ liệu chưa hợp lệ. Hãy kiểm tra lại các ô nhập.')
      } else {
        setFormError(describeAccountError(error, 'change-password'))
      }
    } finally {
      inFlight.current = false
    }
  }

  if (!session.data) return null
  const user = session.data.user

  return (
    <section className="space-y-8" aria-labelledby="account-heading">
      <div className="space-y-2">
        <h1 id="account-heading" className="text-3xl font-semibold tracking-tight">Tài khoản</h1>
        <p className="break-words text-sm text-muted-foreground">
          {user.email} · Tham gia {new Date(user.createdAt).toLocaleDateString('vi-VN')}
        </p>
      </div>

      <section aria-labelledby="password-heading" className="max-w-md space-y-4 rounded-lg border p-4">
        <h2 id="password-heading" className="font-medium">Đổi mật khẩu</h2>
        <p className="text-sm text-muted-foreground">
          Sau khi đổi, các thiết bị khác đang đăng nhập bằng tài khoản này sẽ bị đăng xuất. Thiết bị hiện tại được giữ lại.
        </p>
        <form noValidate className="space-y-4" onSubmit={handleSubmit(onSubmit)}>
          <TextField
            id="current-password"
            label="Mật khẩu hiện tại"
            type="password"
            autoComplete="current-password"
            error={errors.currentPassword?.message}
            {...register('currentPassword')}
          />
          <TextField
            id="new-password"
            label="Mật khẩu mới"
            type="password"
            autoComplete="new-password"
            error={errors.newPassword?.message}
            {...register('newPassword')}
          />
          <TextField
            id="confirm-new-password"
            label="Nhập lại mật khẩu mới"
            type="password"
            autoComplete="new-password"
            error={errors.confirmNewPassword?.message}
            {...register('confirmNewPassword')}
          />
          {formError && <p role="alert" className="text-sm text-destructive">{formError}</p>}
          {done && <p role="status" className="text-sm text-green-700">Đã đổi mật khẩu. Các thiết bị khác đã bị đăng xuất.</p>}
          <Button type="submit" disabled={change.isPending}>{change.isPending ? 'Đang đổi…' : 'Đổi mật khẩu'}</Button>
        </form>
      </section>

      <section aria-labelledby="logout-all-heading" className="max-w-md space-y-3 rounded-lg border p-4">
        <h2 id="logout-all-heading" className="font-medium">Đăng xuất khỏi mọi thiết bị</h2>
        <p className="text-sm text-muted-foreground">
          Dùng khi nghi ngờ có người khác đang dùng tài khoản của bạn, hoặc quên đăng xuất ở máy lạ. Bạn sẽ phải đăng nhập lại cả ở thiết bị này.
        </p>
        {confirming ? (
          <div className="space-y-3">
            <p className="text-sm font-medium">Đăng xuất khỏi tất cả thiết bị?</p>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="destructive"
                disabled={logoutAll.isPending}
                onClick={() => {
                  if (!logoutAll.isPending) logoutAll.mutate(undefined, { onError: () => setConfirming(false) })
                }}
              >
                {logoutAll.isPending ? 'Đang đăng xuất…' : 'Xác nhận đăng xuất tất cả'}
              </Button>
              <Button type="button" variant="outline" disabled={logoutAll.isPending} onClick={() => setConfirming(false)}>
                Hủy
              </Button>
            </div>
          </div>
        ) : (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              logoutAll.reset()
              setConfirming(true)
            }}
          >
            Đăng xuất khỏi mọi thiết bị
          </Button>
        )}
        {logoutAll.isError && (
          <p role="alert" className="text-sm text-destructive">{describeAccountError(logoutAll.error, 'logout-all')}</p>
        )}
      </section>
    </section>
  )
}
