import { MutationObserver } from '@tanstack/react-query'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import App from '@/app/App'
import { createAppQueryClient } from '@/app/queryClient'
import { apiFetch } from '@/lib/api/client'
import {
  apiErrorResponse,
  jsonResponse,
  renderWithProviders,
  session,
  stubFetch,
  type FetchCall,
} from '@/test/utils'
import { authKeys } from './api'

// Server giả có trạng thái: đủ để chạy cả luồng guard → đăng nhập → đăng xuất qua App thật.
function fakeServer(options: { loggedIn?: boolean; onUnknown?: (call: FetchCall) => Response } = {}) {
  const state = { loggedIn: options.loggedIn ?? false }
  const stub = stubFetch(call => {
    if (call.url === '/api/auth/session') {
      return state.loggedIn ? jsonResponse(200, { data: session }) : apiErrorResponse(401, 'AUTH_REQUIRED')
    }
    if (call.url === '/api/auth/login') {
      state.loggedIn = true
      return jsonResponse(200, { data: session })
    }
    if (call.url === '/api/auth/logout') {
      if (call.headers['X-CSRF-Token'] !== session.csrfToken) return apiErrorResponse(403, 'CSRF_INVALID')
      state.loggedIn = false
      return jsonResponse(204)
    }
    // Trang /workspaces gọi danh sách nhóm: trả trang rỗng đúng dạng của docs/API.md mục 6.
    if (call.method === 'GET' && call.url.startsWith('/api/workspaces?') && !options.onUnknown) {
      return jsonResponse(200, { data: [], meta: { page: 1, limit: 10, total: 0, totalPages: 0 } })
    }
    return options.onUnknown ? options.onUnknown(call) : apiErrorResponse(404, 'NOT_FOUND')
  })
  return { state, ...stub }
}

const callsTo = (calls: FetchCall[], url: string) => calls.filter(c => c.url === url)

describe('guard: trang riêng tư', () => {
  it('chưa đăng nhập vào /workspaces thì chuyển về trang đăng nhập', async () => {
    const { calls } = fakeServer()
    renderWithProviders(<App />, { entries: ['/workspaces'] })

    expect(await screen.findByRole('heading', { name: 'Đăng nhập' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Workspace của tôi' })).not.toBeInTheDocument()
    expect(callsTo(calls, '/api/auth/session')).toHaveLength(1)
  })

  it('trong lúc kiểm phiên chỉ hiện trạng thái đang tải, không lộ nội dung riêng tư', async () => {
    stubFetch(() => new Promise(() => {})) // phiên không bao giờ trả lời
    renderWithProviders(<App />, { entries: ['/workspaces'] })

    expect(await screen.findByText('Đang kiểm tra phiên đăng nhập…')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Workspace của tôi' })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Đăng nhập' })).not.toBeInTheDocument()
  })

  it('đăng nhập xong quay lại đúng trang đang định vào (kể cả query)', async () => {
    fakeServer()
    const user = userEvent.setup()
    renderWithProviders(<App />, { entries: ['/dev/ui-states?x=1'] })

    await screen.findByRole('heading', { name: 'Đăng nhập' })
    await user.type(screen.getByLabelText('Email'), 'an@example.com')
    await user.type(screen.getByLabelText('Mật khẩu'), 'matkhau12345')
    await user.click(screen.getByRole('button', { name: 'Đăng nhập' }))

    expect(await screen.findByRole('heading', { name: 'Trạng thái giao diện' })).toBeInTheDocument()
  })

  it('đã đăng nhập vào /login hoặc /register thì chuyển tới /workspaces', async () => {
    fakeServer({ loggedIn: true })
    const first = renderWithProviders(<App />, { entries: ['/login'] })
    expect(await screen.findByRole('heading', { name: 'Workspace của tôi' })).toBeInTheDocument()
    first.unmount()

    renderWithProviders(<App />, { entries: ['/register'] })
    expect(await screen.findByRole('heading', { name: 'Workspace của tôi' })).toBeInTheDocument()
  })

  it('lỗi mạng khi kiểm phiên KHÔNG bị coi là đăng xuất: hiện lỗi cho người dùng thử lại, rồi vào được', async () => {
    let online = false
    const { calls } = stubFetch(call =>
      online
        ? call.url === '/api/auth/session'
          ? jsonResponse(200, { data: session })
          : jsonResponse(200, { data: [], meta: { page: 1, limit: 10, total: 0, totalPages: 0 } })
        : Promise.reject(new TypeError('Failed to fetch')),
    )
    const queryClient = createAppQueryClient()
    queryClient.setQueryDefaults(authKeys.session, { retryDelay: 1 })
    const user = userEvent.setup()
    renderWithProviders(<App />, { entries: ['/workspaces'], queryClient })

    expect(await screen.findByText('Không kiểm tra được phiên đăng nhập')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Đăng nhập' })).not.toBeInTheDocument()
    // GET an toàn nên được thử lại tối đa 2 lần (tổng 3 lần) trước khi báo lỗi.
    expect(callsTo(calls, '/api/auth/session')).toHaveLength(3)

    online = true
    await user.click(screen.getByRole('button', { name: 'Thử lại' }))
    expect(await screen.findByRole('heading', { name: 'Workspace của tôi' })).toBeInTheDocument()
  })

  it('lỗi 500 khi kiểm phiên hiện lỗi, không thử lại, không đẩy về đăng nhập', async () => {
    const { calls } = stubFetch(() => apiErrorResponse(500, 'INTERNAL_ERROR'))
    renderWithProviders(<App />, { entries: ['/workspaces'] })

    expect(await screen.findByText('Không kiểm tra được phiên đăng nhập')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Đăng nhập' })).not.toBeInTheDocument()
    expect(callsTo(calls, '/api/auth/session')).toHaveLength(1)
  })

  it('trang không tồn tại vẫn hiện 404 riêng, không bị ép đăng nhập', async () => {
    fakeServer()
    renderWithProviders(<App />, { entries: ['/khong-co-trang-nay'] })

    expect(await screen.findByRole('heading', { name: 'Không tìm thấy trang' })).toBeInTheDocument()
  })
})

describe('đăng xuất', () => {
  async function renderLoggedIn() {
    const server = fakeServer({ loggedIn: true })
    const queryClient = createAppQueryClient()
    // Dữ liệu riêng tư giả đang nằm trong cache; đăng xuất phải xóa nó.
    queryClient.setQueryData(['workspaces', 'list'], [{ id: 'w1', name: 'Nhóm Web' }])
    const user = userEvent.setup()
    renderWithProviders(<App />, { entries: ['/workspaces'], queryClient })
    await screen.findByRole('heading', { name: 'Workspace của tôi' })
    return { ...server, queryClient, user }
  }

  it('hiện email người dùng và nút Đăng xuất trên header', async () => {
    await renderLoggedIn()

    expect(screen.getByText('an@example.com')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Đăng xuất' })).toBeInTheDocument()
  })

  it('gửi X-CSRF-Token của phiên và body {}, rồi xóa sạch dữ liệu riêng tư và về trang đăng nhập', async () => {
    const { calls, queryClient, user } = await renderLoggedIn()

    await user.click(screen.getByRole('button', { name: 'Đăng xuất' }))

    expect(await screen.findByRole('heading', { name: 'Đăng nhập' })).toBeInTheDocument()
    const logout = callsTo(calls, '/api/auth/logout')
    expect(logout).toHaveLength(1)
    expect(logout[0]!.method).toBe('POST')
    expect(logout[0]!.headers['X-CSRF-Token']).toBe(session.csrfToken)
    expect(logout[0]!.headers['X-TeamBoard-Client']).toBe('web')
    expect(logout[0]!.body).toEqual({})
    expect(queryClient.getQueryData(['workspaces', 'list'])).toBeUndefined()
    expect(queryClient.getQueryData(authKeys.session)).toBeNull()
    // Sau đăng xuất, quay lại trang riêng tư không còn thấy nội dung cũ.
    expect(screen.queryByText('an@example.com')).not.toBeInTheDocument()
  })

  it('bấm nhiều lần chỉ gửi một request', async () => {
    const { calls, user } = await renderLoggedIn()
    const button = screen.getByRole('button', { name: 'Đăng xuất' })

    await user.dblClick(button)

    await screen.findByRole('heading', { name: 'Đăng nhập' })
    expect(callsTo(calls, '/api/auth/logout')).toHaveLength(1)
  })

  it('mất mạng khi đăng xuất: báo lỗi, VẪN đang đăng nhập và dữ liệu giữ nguyên (không đăng xuất giả)', async () => {
    const { queryClient, user } = await renderLoggedIn()
    stubFetch(() => Promise.reject(new TypeError('Failed to fetch')))

    await user.click(screen.getByRole('button', { name: 'Đăng xuất' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Không đăng xuất được')
    expect(screen.getByRole('heading', { name: 'Workspace của tôi' })).toBeInTheDocument()
    expect(queryClient.getQueryData(['workspaces', 'list'])).toBeDefined()
    expect(queryClient.getQueryData(authKeys.session)).toEqual(session)
    expect(screen.getByRole('button', { name: 'Đăng xuất' })).toBeEnabled()
  })

  it('phiên đã hết hạn ở server (401): coi như đã đăng xuất và về trang đăng nhập', async () => {
    const { user } = await renderLoggedIn()
    stubFetch(() => apiErrorResponse(401, 'AUTH_REQUIRED'))

    await user.click(screen.getByRole('button', { name: 'Đăng xuất' }))

    expect(await screen.findByRole('heading', { name: 'Đăng nhập' })).toBeInTheDocument()
  })
})

describe('xử lý lỗi toàn cục (docs/API.md mục 12)', () => {
  it('một request riêng tư nhận 401 giữa chừng: xóa dữ liệu riêng tư và về trang đăng nhập', async () => {
    const { queryClient } = await (async () => {
      fakeServer({ loggedIn: true, onUnknown: () => apiErrorResponse(401, 'AUTH_REQUIRED') })
      const queryClient = createAppQueryClient()
      queryClient.setQueryData(['workspaces', 'list'], [{ id: 'w1' }])
      renderWithProviders(<App />, { entries: ['/workspaces'], queryClient })
      await screen.findByRole('heading', { name: 'Workspace của tôi' })
      return { queryClient }
    })()

    await queryClient.fetchQuery({ queryKey: ['workspaces', 'detail'], queryFn: () => apiFetch('/workspaces/w1') }).catch(() => {})

    expect(await screen.findByRole('heading', { name: 'Đăng nhập' })).toBeInTheDocument()
    expect(queryClient.getQueryData(['workspaces', 'list'])).toBeUndefined()
    expect(queryClient.getQueryData(authKeys.session)).toBeNull()
  })

  it('CSRF_INVALID: tải lại phiên để lấy CSRF mới nhưng KHÔNG tự gửi lại thao tác bị từ chối', async () => {
    const { calls, mock } = fakeServer({ loggedIn: true, onUnknown: () => apiErrorResponse(403, 'CSRF_INVALID') })
    const queryClient = createAppQueryClient()
    renderWithProviders(<App />, { entries: ['/workspaces'], queryClient })
    await screen.findByRole('heading', { name: 'Workspace của tôi' })
    const sessionCallsBefore = callsTo(calls, '/api/auth/session').length

    // Làm cho phiên trong cache coi như đã cũ để invalidate phải tải lại.
    await new MutationObserver(queryClient, {
      mutationFn: () => apiFetch('/workspaces', { method: 'POST', body: { name: 'X' }, csrfToken: session.csrfToken }),
    })
      .mutate()
      .catch(() => {})

    await waitFor(() => expect(callsTo(calls, '/api/auth/session').length).toBe(sessionCallsBefore + 1))
    expect(callsTo(calls, '/api/workspaces')).toHaveLength(1)
    expect(mock.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(1)
    // Vẫn ở trang riêng tư vì phiên còn hợp lệ.
    expect(screen.getByRole('heading', { name: 'Workspace của tôi' })).toBeInTheDocument()
  })

  it('lỗi 500 ở request khác không đụng tới trạng thái đăng nhập', async () => {
    fakeServer({ loggedIn: true, onUnknown: () => apiErrorResponse(500, 'INTERNAL_ERROR') })
    const queryClient = createAppQueryClient()
    renderWithProviders(<App />, { entries: ['/workspaces'], queryClient })
    await screen.findByRole('heading', { name: 'Workspace của tôi' })

    await queryClient.fetchQuery({ queryKey: ['x'], queryFn: () => apiFetch('/x') }).catch(() => {})

    expect(queryClient.getQueryData(authKeys.session)).toEqual(session)
    expect(screen.getByRole('heading', { name: 'Workspace của tôi' })).toBeInTheDocument()
  })
})

describe('đăng xuất ở tab khác của cùng trình duyệt', () => {
  it.skipIf(typeof BroadcastChannel === 'undefined')(
    'tab này bỏ dữ liệu riêng tư và về trang đăng nhập ngay khi nhận thông báo logout',
    async () => {
      fakeServer({ loggedIn: true })
      const queryClient = createAppQueryClient()
      queryClient.setQueryData(['workspaces', 'list'], [{ id: 'w1' }])
      renderWithProviders(<App />, { entries: ['/workspaces'], queryClient })
      await screen.findByRole('heading', { name: 'Workspace của tôi' })

      const otherTab = new BroadcastChannel('teamboard-auth')
      otherTab.postMessage({ type: 'logout' })
      otherTab.close()

      expect(await screen.findByRole('heading', { name: 'Đăng nhập' })).toBeInTheDocument()
      expect(queryClient.getQueryData(['workspaces', 'list'])).toBeUndefined()
    },
  )

  it.skipIf(typeof BroadcastChannel === 'undefined')('bỏ qua thông báo sai định dạng', async () => {
    fakeServer({ loggedIn: true })
    renderWithProviders(<App />, { entries: ['/workspaces'] })
    await screen.findByRole('heading', { name: 'Workspace của tôi' })

    const otherTab = new BroadcastChannel('teamboard-auth')
    otherTab.postMessage({ type: 'khac' })
    otherTab.postMessage('logout')
    otherTab.postMessage(null)
    otherTab.close()
    await new Promise(resolve => setTimeout(resolve, 50))

    expect(screen.getByRole('heading', { name: 'Workspace của tôi' })).toBeInTheDocument()
  })
})
