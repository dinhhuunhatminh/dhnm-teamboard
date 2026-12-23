import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import App from '@/app/App'
import { apiErrorResponse, jsonResponse, renderWithProviders, session, stubFetch, type FetchCall } from '@/test/utils'

type Handlers = { change?: () => Response; logoutAll?: () => Response }

function setup(handlers: Handlers = {}) {
  return stubFetch(call => {
    const url = new URL(call.url, 'http://x')
    if (url.pathname === '/api/auth/session') return jsonResponse(200, { data: session })
    if (call.method !== 'GET' && call.headers['X-CSRF-Token'] !== session.csrfToken) return apiErrorResponse(403, 'CSRF_INVALID')
    if (url.pathname === '/api/auth/change-password') return handlers.change?.() ?? new Response(null, { status: 204 })
    if (url.pathname === '/api/auth/logout-all') return handlers.logoutAll?.() ?? new Response(null, { status: 204 })
    if (url.pathname === '/api/notifications/unread-count') return jsonResponse(200, { data: { count: 0 } })
    return apiErrorResponse(404, 'NOT_FOUND')
  })
}

const writes = (calls: FetchCall[]) => calls.filter(call => call.method !== 'GET')

async function open(handlers: Handlers = {}) {
  const server = setup(handlers)
  renderWithProviders(<App />, { entries: ['/account'] })
  await screen.findByRole('heading', { level: 1, name: 'Tài khoản' })
  return server
}

async function fill(user: ReturnType<typeof userEvent.setup>, values: { current?: string; next?: string; confirm?: string }) {
  if (values.current !== undefined) await user.type(screen.getByLabelText('Mật khẩu hiện tại'), values.current)
  if (values.next !== undefined) await user.type(screen.getByLabelText('Mật khẩu mới'), values.next)
  if (values.confirm !== undefined) await user.type(screen.getByLabelText('Nhập lại mật khẩu mới'), values.confirm)
}

describe('trang Tài khoản', () => {
  it('hiện email và ngày tham gia; có liên kết từ thanh đầu trang', async () => {
    await open()
    expect(screen.getAllByText(new RegExp(session.user.email)).length).toBeGreaterThan(1)
    expect(screen.getByRole('link', { name: `Tài khoản của ${session.user.email}` })).toHaveAttribute('href', '/account')
  })

  it('chặn ngay ở form: để trống, mật khẩu mới ngắn, nhập lại không khớp, trùng mật khẩu cũ; không gọi API', async () => {
    const user = userEvent.setup()
    const { calls } = await open()
    await user.click(screen.getByRole('button', { name: 'Đổi mật khẩu' }))
    expect(await screen.findByText('Vui lòng nhập mật khẩu.')).toBeInTheDocument()
    await fill(user, { current: 'mat-khau-cu-1', next: 'ngan', confirm: 'khac' })
    await user.click(screen.getByRole('button', { name: 'Đổi mật khẩu' }))
    expect(await screen.findByText('Mật khẩu cần ít nhất 8 ký tự.')).toBeInTheDocument()
    expect(writes(calls)).toHaveLength(0)
  })

  it('nhập lại không khớp: báo ở ô nhập lại', async () => {
    const user = userEvent.setup()
    const { calls } = await open()
    await fill(user, { current: 'mat-khau-cu-1', next: 'mat-khau-moi-2', confirm: 'mat-khau-khac-3' })
    await user.click(screen.getByRole('button', { name: 'Đổi mật khẩu' }))
    expect(await screen.findByText('Mật khẩu nhập lại không khớp.')).toBeInTheDocument()
    expect(writes(calls)).toHaveLength(0)
  })

  it('mật khẩu mới trùng mật khẩu hiện tại: báo lỗi, không gọi API', async () => {
    const user = userEvent.setup()
    const { calls } = await open()
    await fill(user, { current: 'mat-khau-giong-1', next: 'mat-khau-giong-1', confirm: 'mat-khau-giong-1' })
    await user.click(screen.getByRole('button', { name: 'Đổi mật khẩu' }))
    expect(await screen.findByText('Mật khẩu mới phải khác mật khẩu hiện tại.')).toBeInTheDocument()
    expect(writes(calls)).toHaveLength(0)
  })

  it('thành công: gửi đúng body kèm CSRF (không gửi ô nhập lại), xóa sạch các ô, báo đã đổi', async () => {
    const user = userEvent.setup()
    const { calls } = await open()
    await fill(user, { current: 'mat-khau-cu-1', next: 'mat-khau-moi-2', confirm: 'mat-khau-moi-2' })
    await user.click(screen.getByRole('button', { name: 'Đổi mật khẩu' }))
    await waitFor(() => expect(writes(calls)).toHaveLength(1))
    expect(writes(calls)[0]!.url).toBe('/api/auth/change-password')
    expect(writes(calls)[0]!.body).toEqual({ currentPassword: 'mat-khau-cu-1', newPassword: 'mat-khau-moi-2' })
    expect(writes(calls)[0]!.headers['X-CSRF-Token']).toBe(session.csrfToken)
    expect(await screen.findByRole('status')).toHaveTextContent('Đã đổi mật khẩu')
    expect(screen.getByLabelText('Mật khẩu hiện tại')).toHaveValue('')
    expect(screen.getByLabelText('Mật khẩu mới')).toHaveValue('')
    expect(screen.getByLabelText('Nhập lại mật khẩu mới')).toHaveValue('')
  })

  it('sai mật khẩu hiện tại: lỗi gắn vào ô đó, giữ nguyên các ô còn lại', async () => {
    const user = userEvent.setup()
    await open({ change: () => apiErrorResponse(400, 'CURRENT_PASSWORD_INVALID') })
    await fill(user, { current: 'sai-mat-khau-1', next: 'mat-khau-moi-2', confirm: 'mat-khau-moi-2' })
    await user.click(screen.getByRole('button', { name: 'Đổi mật khẩu' }))
    expect(await screen.findByText('Mật khẩu hiện tại không đúng.')).toBeInTheDocument()
    expect(screen.getByLabelText('Mật khẩu mới')).toHaveValue('mat-khau-moi-2')
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('lỗi máy chủ: hiện thông báo chung, không lộ message thô, giữ nội dung đã nhập', async () => {
    const user = userEvent.setup()
    await open({ change: () => apiErrorResponse(500, 'INTERNAL_ERROR') })
    await fill(user, { current: 'mat-khau-cu-1', next: 'mat-khau-moi-2', confirm: 'mat-khau-moi-2' })
    await user.click(screen.getByRole('button', { name: 'Đổi mật khẩu' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Máy chủ đang gặp sự cố')
    expect(screen.getByLabelText('Mật khẩu hiện tại')).toHaveValue('mat-khau-cu-1')
  })

  it('bấm Đổi mật khẩu nhiều lần liên tiếp chỉ gửi một yêu cầu', async () => {
    const user = userEvent.setup()
    const { calls } = await open()
    await fill(user, { current: 'mat-khau-cu-1', next: 'mat-khau-moi-2', confirm: 'mat-khau-moi-2' })
    const button = screen.getByRole('button', { name: 'Đổi mật khẩu' })
    await user.dblClick(button)
    await waitFor(() => expect(writes(calls).length).toBeGreaterThan(0))
    expect(writes(calls)).toHaveLength(1)
  })

  it('đăng xuất mọi thiết bị: hỏi xác nhận, gửi POST kèm CSRF, rồi về trang đăng nhập', async () => {
    const user = userEvent.setup()
    const { calls } = await open()
    await user.click(screen.getByRole('button', { name: 'Đăng xuất khỏi mọi thiết bị' }))
    expect(writes(calls)).toHaveLength(0)
    await user.click(screen.getByRole('button', { name: 'Xác nhận đăng xuất tất cả' }))
    await waitFor(() => expect(writes(calls)).toHaveLength(1))
    expect(writes(calls)[0]!.url).toBe('/api/auth/logout-all')
    expect(writes(calls)[0]!.headers['X-CSRF-Token']).toBe(session.csrfToken)
    expect(await screen.findByRole('heading', { name: /Đăng nhập/ })).toBeInTheDocument()
  })

  it('Hủy khi hỏi xác nhận: không gọi API', async () => {
    const user = userEvent.setup()
    const { calls } = await open()
    await user.click(screen.getByRole('button', { name: 'Đăng xuất khỏi mọi thiết bị' }))
    await user.click(screen.getByRole('button', { name: 'Hủy' }))
    expect(writes(calls)).toHaveLength(0)
    expect(screen.getByRole('button', { name: 'Đăng xuất khỏi mọi thiết bị' })).toBeInTheDocument()
  })

  it('đăng xuất mọi thiết bị lỗi mạng/máy chủ: vẫn đăng nhập và có thông báo', async () => {
    const user = userEvent.setup()
    await open({ logoutAll: () => apiErrorResponse(500, 'INTERNAL_ERROR') })
    await user.click(screen.getByRole('button', { name: 'Đăng xuất khỏi mọi thiết bị' }))
    await user.click(screen.getByRole('button', { name: 'Xác nhận đăng xuất tất cả' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Máy chủ đang gặp sự cố')
    expect(screen.getByRole('heading', { level: 1, name: 'Tài khoản' })).toBeInTheDocument()
  })
})
