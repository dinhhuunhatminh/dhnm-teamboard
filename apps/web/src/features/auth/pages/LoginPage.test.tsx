import { fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes, useLocation, type InitialEntry } from 'react-router'
import { describe, expect, it } from 'vitest'
import { authKeys } from '../api'
import { apiErrorResponse, deferred, jsonResponse, renderWithProviders, session, stubFetch } from '@/test/utils'
import { LoginPage } from './LoginPage'

// Hiện trạng thái điều hướng để kiểm trang đích và state được truyền.
function Destination({ label }: { label: string }) {
  const location = useLocation()
  return <p>{`${label}:${location.pathname}${location.search}`}</p>
}

function setup(options: { entries?: InitialEntry[] } = {}) {
  const view = renderWithProviders(
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/workspaces" element={<Destination label="WORKSPACES" />} />
      <Route path="/w/:id" element={<Destination label="WORKSPACE" />} />
    </Routes>,
    { entries: options.entries ?? ['/login'] },
  )
  return {
    ...view,
    user: userEvent.setup(),
    email: () => screen.getByLabelText('Email') as HTMLInputElement,
    password: () => screen.getByLabelText('Mật khẩu') as HTMLInputElement,
    submit: () => screen.getByRole('button', { name: /Đăng nhập|Đang đăng nhập/ }),
  }
}

async function fillAndSubmit(ctx: ReturnType<typeof setup>, email = 'an@example.com', password = 'matkhau12345') {
  await ctx.user.type(ctx.email(), email)
  await ctx.user.type(ctx.password(), password)
  await ctx.user.click(ctx.submit())
}

describe('LoginPage: gọi API', () => {
  it('đăng nhập thành công: gửi email đã chuẩn hóa và mật khẩu nguyên vẹn, lưu phiên vào cache, chuyển tới /workspaces', async () => {
    const { calls } = stubFetch(() => jsonResponse(200, { data: session }))
    const ctx = setup()

    await fillAndSubmit(ctx, '  An@Example.com ', '  matkhau12345 ')

    expect(await screen.findByText('WORKSPACES:/workspaces')).toBeInTheDocument()
    expect(calls).toHaveLength(1)
    expect(calls[0]!.url).toBe('/api/auth/login')
    expect(calls[0]!.method).toBe('POST')
    expect(calls[0]!.body).toEqual({ email: 'an@example.com', password: '  matkhau12345 ' })
    expect(calls[0]!.headers['X-TeamBoard-Client']).toBe('web')
    expect(calls[0]!.headers['X-CSRF-Token']).toBeUndefined()
    expect(ctx.queryClient.getQueryData(authKeys.session)).toEqual(session)
  })

  it('quay lại trang đang định vào (state.from) sau khi đăng nhập', async () => {
    stubFetch(() => jsonResponse(200, { data: session }))
    const ctx = setup({ entries: [{ pathname: '/login', state: { from: '/w/abc?page=2' } }] })

    await fillAndSubmit(ctx)

    expect(await screen.findByText('WORKSPACE:/w/abc?page=2')).toBeInTheDocument()
  })

  it('state.from là URL ngoài (open redirect) thì bị bỏ qua, về /workspaces', async () => {
    stubFetch(() => jsonResponse(200, { data: session }))
    const ctx = setup({ entries: [{ pathname: '/login', state: { from: 'https://evil.example.com/steal' } }] })

    await fillAndSubmit(ctx)

    expect(await screen.findByText('WORKSPACES:/workspaces')).toBeInTheDocument()
  })

  it('sai email/mật khẩu: hiện thông báo chung, giữ nguyên nội dung form, không chuyển trang', async () => {
    stubFetch(() => apiErrorResponse(401, 'INVALID_CREDENTIALS'))
    const ctx = setup()

    await fillAndSubmit(ctx)

    expect(await screen.findByRole('alert')).toHaveTextContent('Email hoặc mật khẩu không đúng.')
    expect(ctx.email().value).toBe('an@example.com')
    expect(ctx.password().value).toBe('matkhau12345')
    expect(ctx.submit()).toBeEnabled()
    expect(screen.queryByText(/WORKSPACES/)).not.toBeInTheDocument()
    expect(ctx.queryClient.getQueryData(authKeys.session)).toBeUndefined()
  })

  it('không hiển thị message thô của server', async () => {
    stubFetch(() => apiErrorResponse(401, 'INVALID_CREDENTIALS'))
    const ctx = setup()

    await fillAndSubmit(ctx)

    await screen.findByRole('alert')
    expect(screen.queryByText('thông báo của server')).not.toBeInTheDocument()
  })

  it('429: báo số giây chờ lấy từ Retry-After', async () => {
    stubFetch(() => apiErrorResponse(429, 'RATE_LIMITED', { headers: { 'Retry-After': '42' } }))
    const ctx = setup()

    await fillAndSubmit(ctx)

    expect(await screen.findByRole('alert')).toHaveTextContent('thử lại sau 42 giây')
  })

  it('mất mạng: báo lỗi kết nối, giữ form, KHÔNG coi là đăng nhập sai', async () => {
    stubFetch(() => Promise.reject(new TypeError('Failed to fetch')))
    const ctx = setup()

    await fillAndSubmit(ctx)

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Không kết nối được máy chủ')
    expect(alert).not.toHaveTextContent('không đúng')
    expect(ctx.email().value).toBe('an@example.com')
  })

  it('lỗi 500 kèm HTML: chỉ hiện thông báo chung, không lộ nội dung phản hồi', async () => {
    stubFetch(() => new Response('<html>nginx 1.2.3 stack trace /var/app</html>', { status: 500 }))
    const ctx = setup()

    await fillAndSubmit(ctx)

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Máy chủ đang gặp sự cố')
    expect(document.body).not.toHaveTextContent(/nginx|stack trace|\/var\/app/)
  })

  it('lỗi validation từ server hiện ngay dưới đúng ô nhập', async () => {
    stubFetch(() =>
      apiErrorResponse(400, 'VALIDATION_ERROR', { fields: [{ path: 'email', message: 'Email do server báo sai.' }] }),
    )
    const ctx = setup()

    await fillAndSubmit(ctx)

    expect(await screen.findByText('Email do server báo sai.')).toBeInTheDocument()
    expect(ctx.email()).toHaveAttribute('aria-invalid', 'true')
  })

  it('409 ALREADY_AUTHENTICATED: tải lại phiên để chuyển hướng và báo cho người dùng', async () => {
    const { calls } = stubFetch(call =>
      call.url === '/api/auth/login' ? apiErrorResponse(409, 'ALREADY_AUTHENTICATED') : jsonResponse(200, { data: session }),
    )
    const ctx = setup()

    await fillAndSubmit(ctx)

    expect(await screen.findByRole('alert')).toHaveTextContent('Bạn đang đăng nhập')
    await waitFor(() => expect(calls.some(c => c.url === '/api/auth/session')).toBe(true))
  })
})

describe('LoginPage: chống gửi lặp và kiểm tra phía client', () => {
  it('Enter/submit liên tiếp trong lúc chờ chỉ gửi đúng một request, nút bị khóa và đổi chữ', async () => {
    const gate = deferred<Response>()
    const { mock } = stubFetch(() => gate.promise)
    const ctx = setup()
    await ctx.user.type(ctx.email(), 'an@example.com')
    await ctx.user.type(ctx.password(), 'matkhau12345')

    const form = ctx.submit().closest('form')!
    fireEvent.submit(form)
    fireEvent.submit(form)
    fireEvent.submit(form)

    await waitFor(() => expect(ctx.submit()).toBeDisabled())
    expect(ctx.submit()).toHaveTextContent('Đang đăng nhập…')
    expect(form).toHaveAttribute('aria-busy', 'true')
    expect(mock).toHaveBeenCalledTimes(1)

    gate.resolve(jsonResponse(200, { data: session }))
    expect(await screen.findByText('WORKSPACES:/workspaces')).toBeInTheDocument()
    expect(mock).toHaveBeenCalledTimes(1)
  })

  it('form trống: báo lỗi từng ô và KHÔNG gọi API', async () => {
    const { mock } = stubFetch(() => jsonResponse(200, { data: session }))
    const ctx = setup()

    await ctx.user.click(ctx.submit())

    expect(await screen.findByText('Vui lòng nhập email.')).toBeInTheDocument()
    expect(screen.getByText('Vui lòng nhập mật khẩu.')).toBeInTheDocument()
    expect(mock).not.toHaveBeenCalled()
  })

  it('email sai định dạng bị chặn ở client, không gọi API', async () => {
    const { mock } = stubFetch(() => jsonResponse(200, { data: session }))
    const ctx = setup()

    await fillAndSubmit(ctx, 'khong-phai-email')

    expect(await screen.findByText('Email không đúng định dạng.')).toBeInTheDocument()
    expect(mock).not.toHaveBeenCalled()
  })

  it('mật khẩu dài quá 128 ký tự (tính theo code point) bị chặn ở client', async () => {
    const { mock } = stubFetch(() => jsonResponse(200, { data: session }))
    const ctx = setup()
    await ctx.user.type(ctx.email(), 'an@example.com')
    await ctx.user.click(ctx.password())
    await ctx.user.paste('😀'.repeat(129))
    await ctx.user.click(ctx.submit())

    expect(await screen.findByText('Mật khẩu tối đa 128 ký tự.')).toBeInTheDocument()
    expect(mock).not.toHaveBeenCalled()
  })

  it('có thể gửi lại sau khi lỗi: lần hai thành công', async () => {
    let attempt = 0
    stubFetch(() => (++attempt === 1 ? apiErrorResponse(401, 'INVALID_CREDENTIALS') : jsonResponse(200, { data: session })))
    const ctx = setup()

    await fillAndSubmit(ctx)
    await screen.findByRole('alert')
    await ctx.user.click(ctx.submit())

    expect(await screen.findByText('WORKSPACES:/workspaces')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('LoginPage: sau khi đăng ký', () => {
  it('hiện thông báo thành công và điền sẵn email từ state', () => {
    stubFetch(() => jsonResponse(200, { data: session }))
    const ctx = setup({ entries: [{ pathname: '/login', state: { registeredEmail: 'moi@example.com' } }] })

    expect(screen.getByRole('status')).toHaveTextContent('Tạo tài khoản thành công')
    expect(ctx.email().value).toBe('moi@example.com')
  })

  it('state sai kiểu thì bị bỏ qua, không hiện thông báo', () => {
    stubFetch(() => jsonResponse(200, { data: session }))
    const ctx = setup({ entries: [{ pathname: '/login', state: { registeredEmail: { x: 1 } } }] })

    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(ctx.email().value).toBe('')
  })

  it('không có thông báo khi vào trang đăng nhập bình thường, và có liên kết sang đăng ký', () => {
    stubFetch(() => jsonResponse(200, { data: session }))
    setup()

    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Tạo tài khoản' })).toHaveAttribute('href', '/register')
  })
})
