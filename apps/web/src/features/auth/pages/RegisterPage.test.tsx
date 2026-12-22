import { fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes, useLocation } from 'react-router'
import { describe, expect, it } from 'vitest'
import { apiErrorResponse, deferred, jsonResponse, renderWithProviders, stubFetch } from '@/test/utils'
import { RegisterPage } from './RegisterPage'

const created = { id: '22222222-2222-4222-8222-222222222222', email: 'moi@example.com', createdAt: '2026-12-04T00:00:00.000Z' }

// Trang đích của đăng ký: hiện state mà RegisterPage truyền sang.
function LoginDestination() {
  const location = useLocation()
  const state = location.state as { registeredEmail?: string } | null
  return <p>{`LOGIN registeredEmail=${state?.registeredEmail ?? 'none'}`}</p>
}

function setup() {
  const view = renderWithProviders(
    <Routes>
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/login" element={<LoginDestination />} />
    </Routes>,
    { entries: ['/register'] },
  )
  return {
    ...view,
    user: userEvent.setup(),
    email: () => screen.getByLabelText('Email') as HTMLInputElement,
    password: () => screen.getByLabelText(/^Mật khẩu/) as HTMLInputElement,
    confirm: () => screen.getByLabelText('Nhập lại mật khẩu') as HTMLInputElement,
    submit: () => screen.getByRole('button', { name: /Tạo tài khoản|Đang tạo tài khoản/ }),
  }
}

async function fill(ctx: ReturnType<typeof setup>, email = 'moi@example.com', password = 'matkhau12345', confirm = password) {
  await ctx.user.type(ctx.email(), email)
  await ctx.user.type(ctx.password(), password)
  await ctx.user.type(ctx.confirm(), confirm)
}

describe('RegisterPage: gọi API', () => {
  it('thành công: chỉ gửi email và mật khẩu (không gửi confirmPassword), rồi chuyển sang đăng nhập kèm email', async () => {
    const { calls } = stubFetch(() => jsonResponse(201, { data: created }))
    const ctx = setup()

    await fill(ctx, '  Moi@Example.com ', 'matkhau12345')
    await ctx.user.click(ctx.submit())

    expect(await screen.findByText('LOGIN registeredEmail=moi@example.com')).toBeInTheDocument()
    expect(calls).toHaveLength(1)
    expect(calls[0]!.url).toBe('/api/auth/register')
    expect(calls[0]!.method).toBe('POST')
    expect(calls[0]!.body).toEqual({ email: 'moi@example.com', password: 'matkhau12345' })
    expect(calls[0]!.headers['X-TeamBoard-Client']).toBe('web')
  })

  it('đăng ký không tạo phiên: không lưu gì vào cache đăng nhập', async () => {
    stubFetch(() => jsonResponse(201, { data: created }))
    const ctx = setup()

    await fill(ctx)
    await ctx.user.click(ctx.submit())
    await screen.findByText(/LOGIN registeredEmail/)

    expect(ctx.queryClient.getQueryCache().getAll()).toHaveLength(0)
  })

  it('email đã tồn tại: lỗi hiện ngay dưới ô email, giữ nguyên form, không chuyển trang', async () => {
    stubFetch(() => apiErrorResponse(409, 'EMAIL_TAKEN'))
    const ctx = setup()

    await fill(ctx)
    await ctx.user.click(ctx.submit())

    expect(await screen.findByText('Email này đã được đăng ký.')).toBeInTheDocument()
    expect(ctx.email()).toHaveAttribute('aria-invalid', 'true')
    expect(ctx.email().value).toBe('moi@example.com')
    expect(ctx.password().value).toBe('matkhau12345')
    expect(screen.queryByText(/LOGIN registeredEmail/)).not.toBeInTheDocument()
    expect(ctx.submit()).toBeEnabled()
  })

  it('lỗi validation từ server hiện dưới đúng ô nhập', async () => {
    stubFetch(() =>
      apiErrorResponse(400, 'VALIDATION_ERROR', { fields: [{ path: 'password', message: 'Mật khẩu do server báo sai.' }] }),
    )
    const ctx = setup()

    await fill(ctx)
    await ctx.user.click(ctx.submit())

    expect(await screen.findByText('Mật khẩu do server báo sai.')).toBeInTheDocument()
    expect(ctx.password()).toHaveAttribute('aria-invalid', 'true')
  })

  it('mất mạng: báo lỗi kết nối và giữ form để gửi lại', async () => {
    stubFetch(() => Promise.reject(new TypeError('Failed to fetch')))
    const ctx = setup()

    await fill(ctx)
    await ctx.user.click(ctx.submit())

    expect(await screen.findByRole('alert')).toHaveTextContent('Không kết nối được máy chủ')
    expect(ctx.email().value).toBe('moi@example.com')
  })

  it('429: báo số giây chờ', async () => {
    stubFetch(() => apiErrorResponse(429, 'RATE_LIMITED', { headers: { 'Retry-After': '30' } }))
    const ctx = setup()

    await fill(ctx)
    await ctx.user.click(ctx.submit())

    expect(await screen.findByRole('alert')).toHaveTextContent('thử lại sau 30 giây')
  })

  it('lỗi 500 kèm HTML chỉ hiện thông báo chung', async () => {
    stubFetch(() => new Response('<html>Traceback: /srv/app/secret.py</html>', { status: 500 }))
    const ctx = setup()

    await fill(ctx)
    await ctx.user.click(ctx.submit())

    expect(await screen.findByRole('alert')).toHaveTextContent('Máy chủ đang gặp sự cố')
    expect(document.body).not.toHaveTextContent(/Traceback|secret\.py/)
  })

  it('submit liên tiếp trong lúc chờ chỉ gửi một request (không tạo tài khoản hai lần)', async () => {
    const gate = deferred<Response>()
    const { mock } = stubFetch(() => gate.promise)
    const ctx = setup()
    await fill(ctx)

    const form = ctx.submit().closest('form')!
    fireEvent.submit(form)
    fireEvent.submit(form)
    fireEvent.submit(form)

    await waitFor(() => expect(ctx.submit()).toBeDisabled())
    expect(ctx.submit()).toHaveTextContent('Đang tạo tài khoản…')
    expect(mock).toHaveBeenCalledTimes(1)

    gate.resolve(jsonResponse(201, { data: created }))
    expect(await screen.findByText(/LOGIN registeredEmail/)).toBeInTheDocument()
    expect(mock).toHaveBeenCalledTimes(1)
  })
})

describe('RegisterPage: kiểm tra phía client (không gọi API)', () => {
  it('form trống báo lỗi từng ô', async () => {
    const { mock } = stubFetch(() => jsonResponse(201, { data: created }))
    const ctx = setup()

    await ctx.user.click(ctx.submit())

    expect(await screen.findByText('Vui lòng nhập email.')).toBeInTheDocument()
    expect(screen.getByText('Mật khẩu cần ít nhất 8 ký tự.')).toBeInTheDocument()
    expect(screen.getByText('Vui lòng nhập lại mật khẩu.')).toBeInTheDocument()
    expect(ctx.email()).toHaveAccessibleDescription('Vui lòng nhập email.')
    expect(mock).not.toHaveBeenCalled()
  })

  it('email sai định dạng', async () => {
    const { mock } = stubFetch(() => jsonResponse(201, { data: created }))
    const ctx = setup()

    await fill(ctx, 'abc')
    await ctx.user.click(ctx.submit())

    expect(await screen.findByText('Email không đúng định dạng.')).toBeInTheDocument()
    expect(mock).not.toHaveBeenCalled()
  })

  it('mật khẩu ngắn hơn 8 ký tự', async () => {
    const { mock } = stubFetch(() => jsonResponse(201, { data: created }))
    const ctx = setup()

    await fill(ctx, 'moi@example.com', '1234567')
    await ctx.user.click(ctx.submit())

    expect(await screen.findByText('Mật khẩu cần ít nhất 8 ký tự.')).toBeInTheDocument()
    expect(mock).not.toHaveBeenCalled()
  })

  it('mật khẩu nhập lại không khớp', async () => {
    const { mock } = stubFetch(() => jsonResponse(201, { data: created }))
    const ctx = setup()

    await fill(ctx, 'moi@example.com', 'matkhau12345', 'matkhau12346')
    await ctx.user.click(ctx.submit())

    expect(await screen.findByText('Mật khẩu nhập lại không khớp.')).toBeInTheDocument()
    expect(mock).not.toHaveBeenCalled()
  })

  it('đếm mật khẩu theo code point như backend: 4 emoji bị chặn, 8 emoji được gửi', async () => {
    const { mock } = stubFetch(() => jsonResponse(201, { data: created }))
    const ctx = setup()

    await fill(ctx, 'moi@example.com', '😀😀😀😀')
    await ctx.user.click(ctx.submit())
    expect(await screen.findByText('Mật khẩu cần ít nhất 8 ký tự.')).toBeInTheDocument()
    expect(mock).not.toHaveBeenCalled()

    await ctx.user.clear(ctx.password())
    await ctx.user.clear(ctx.confirm())
    await ctx.user.type(ctx.password(), '😀'.repeat(8))
    await ctx.user.type(ctx.confirm(), '😀'.repeat(8))
    await ctx.user.click(ctx.submit())

    await waitFor(() => expect(mock).toHaveBeenCalledTimes(1))
  })

  it('mật khẩu 8 khoảng trắng hợp lệ (không trim) và được gửi nguyên vẹn', async () => {
    const { calls } = stubFetch(() => jsonResponse(201, { data: created }))
    const ctx = setup()

    await fill(ctx, 'moi@example.com', '        ')
    await ctx.user.click(ctx.submit())

    await waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0]!.body).toEqual({ email: 'moi@example.com', password: '        ' })
  })

  it('có liên kết sang trang đăng nhập', () => {
    stubFetch(() => jsonResponse(201, { data: created }))
    setup()

    expect(screen.getByRole('link', { name: 'Đăng nhập' })).toHaveAttribute('href', '/login')
  })
})
