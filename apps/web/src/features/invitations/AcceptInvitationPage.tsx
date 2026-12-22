import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { LoadingState } from '@/components/feedback/LoadingState'
import { Button, buttonVariants } from '@/components/ui/button'
import { useLogout, useSession } from '@/features/auth/hooks'
import { isApiError } from '@/lib/api/errors'
import { cn } from '@/lib/utils'
import { describeInvitationError } from './errorMessages'
import { useAcceptInvitation } from './hooks'
import { clearPendingToken, loadPendingToken, savePendingToken, tokenFromHash } from './pendingToken'

// Trang người được mời mở từ link: /invitations/accept#token=...
// Nằm NGOÀI RequireAuth có chủ ý: người nhận có thể chưa đăng nhập, và RequireAuth sẽ mang cả fragment (chứa token)
// vào state lịch sử của trình duyệt. Trang này tự giữ token trong sessionStorage rồi xóa nó khỏi thanh địa chỉ.
export function AcceptInvitationPage() {
  const location = useLocation()
  const navigate = useNavigate()
  const session = useSession()
  const logout = useLogout()
  const accept = useAcceptInvitation()

  // Chỉ chạy ở lần dựng đầu: lấy token từ fragment (nếu có) cất vào sessionStorage, nếu không thì lấy bản đã cất trước đó
  // (người nhận vừa đăng nhập/đăng ký xong và được đưa về đây).
  const [token, setToken] = useState<string | null>(() => {
    const fromHash = tokenFromHash(location.hash)
    if (fromHash) {
      savePendingToken(fromHash)
      return fromHash
    }
    return loadPendingToken()
  })
  // Mỗi khi phần #token=... xuất hiện: cất token vào sessionStorage, xóa nó khỏi thanh địa chỉ và lịch sử ngay
  // (thay thế mục hiện tại, không thêm mục mới).
  // Không chỉ lần dựng đầu: người dùng có thể dán một link mời MỚI (ví dụ chủ nhóm mời lại) vào cùng tab đang mở trang
  // này. Khi đó trình duyệt chỉ đổi phần # mà không tải lại trang, nên component vẫn sống và phải nhận token mới.
  const { reset: resetAccept } = accept
  useEffect(() => {
    const fromHash = tokenFromHash(location.hash)
    if (fromHash) {
      savePendingToken(fromHash)
      setToken(fromHash)
      resetAccept()
    }
    if (location.hash) navigate(location.pathname, { replace: true })
  }, [location.hash, location.pathname, navigate, resetAccept])

  function dismiss() {
    clearPendingToken()
    setToken(null)
    accept.reset()
  }

  if (!token) {
    return (
      <section className="space-y-4" aria-labelledby="accept-heading">
        <h1 id="accept-heading" className="text-2xl font-semibold tracking-tight">Không có lời mời để nhận</h1>
        <p className="text-muted-foreground">
          Liên kết mời không hợp lệ hoặc đã được dùng xong. Hãy nhờ người mời gửi lại link mới.
        </p>
        <Link to="/workspaces" className={cn(buttonVariants({ variant: 'outline' }))}>Về danh sách nhóm</Link>
      </section>
    )
  }

  if (session.isPending) return <LoadingState message="Đang kiểm tra phiên đăng nhập…" />

  if (!session.data) {
    // Chưa đăng nhập: quay lại ĐÚNG trang này sau khi đăng nhập (token đã nằm trong sessionStorage, không nằm trong URL).
    const from = '/invitations/accept'
    return (
      <section className="space-y-4" aria-labelledby="accept-heading">
        <h1 id="accept-heading" className="text-2xl font-semibold tracking-tight">Bạn được mời vào một nhóm</h1>
        <p className="text-muted-foreground">
          Hãy đăng nhập hoặc đăng ký bằng đúng email mà người mời đã dùng để mời bạn, rồi quay lại đây để nhận lời mời.
        </p>
        <div className="flex flex-wrap gap-2">
          <Link to="/login" state={{ from }} className={cn(buttonVariants())}>Đăng nhập</Link>
          <Link to="/register" state={{ from }} className={cn(buttonVariants({ variant: 'outline' }))}>Đăng ký</Link>
        </div>
        <Button type="button" variant="ghost" onClick={dismiss}>Bỏ lời mời này</Button>
      </section>
    )
  }

  const email = session.data.user.email
  const invalid = isApiError(accept.error, 'INVITATION_INVALID')

  return (
    <section className="space-y-4" aria-labelledby="accept-heading">
      <h1 id="accept-heading" className="text-2xl font-semibold tracking-tight">Nhận lời mời vào nhóm</h1>
      <p className="text-muted-foreground">
        Bạn đang đăng nhập bằng <strong className="text-foreground">{email}</strong>. Lời mời chỉ dùng được nếu đây đúng là
        email mà người mời đã nhập.
      </p>

      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          disabled={accept.isPending}
          onClick={() => {
            if (accept.isPending) return
            accept.mutate(token, {
              onSuccess: result => {
                // Nhận xong thì token hết giá trị: xóa khỏi sessionStorage rồi vào nhóm.
                clearPendingToken()
                navigate(`/workspaces/${result.workspace.id}`, { replace: true })
              },
            })
          }}
        >
          {accept.isPending ? 'Đang nhận lời mời…' : 'Nhận lời mời'}
        </Button>
        <Button type="button" variant="outline" disabled={accept.isPending} onClick={dismiss}>
          Bỏ lời mời này
        </Button>
      </div>

      {accept.isError && (
        <div className="space-y-3">
          <p role="alert" className="text-sm text-destructive">{describeInvitationError(accept.error, 'accept')}</p>
          {invalid && (
            <Button
              type="button"
              variant="outline"
              disabled={logout.isPending}
              onClick={() => logout.mutate()}
            >
              {logout.isPending ? 'Đang đăng xuất…' : 'Đăng xuất để dùng tài khoản khác'}
            </Button>
          )}
        </div>
      )}
    </section>
  )
}
