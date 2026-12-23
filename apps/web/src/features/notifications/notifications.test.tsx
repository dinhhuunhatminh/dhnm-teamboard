import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import App from '@/app/App'
import { apiErrorResponse, jsonResponse, renderWithProviders, session, stubFetch, type FetchCall } from '@/test/utils'
import type { AppNotification } from './api'

const WS = '00000000-0000-4000-8000-000000000001'
const TASK = '55555555-5555-4555-8555-000000000001'

function item(n: number, over: Partial<AppNotification> = {}): AppNotification {
  return {
    id: `88888888-8888-4888-8888-00000000000${n}`,
    type: 'task_assigned',
    workspaceId: WS,
    taskId: TASK,
    taskTitle: `Việc ${n}`,
    projectId: '44444444-4444-4444-8444-000000000001',
    projectName: 'Dự án A',
    actor: { id: 'u2', email: 'an@example.test' },
    readAt: null,
    createdAt: '2026-12-01T08:00:00.000Z',
    ...over,
  }
}

type Options = { items?: AppNotification[]; unreadCount?: number; totalPages?: number; failList?: boolean }

function fakeServer(options: Options = {}) {
  const state = { items: options.items ?? [item(1), item(2, { type: 'comment_added', readAt: '2026-12-02T00:00:00.000Z' })] }
  const stub = stubFetch(call => {
    const url = new URL(call.url, 'http://x')
    if (url.pathname === '/api/auth/session') return jsonResponse(200, { data: session })
    if (call.method !== 'GET' && call.headers['X-CSRF-Token'] !== session.csrfToken) return apiErrorResponse(403, 'CSRF_INVALID')
    if (url.pathname === '/api/notifications/unread-count') {
      return jsonResponse(200, { data: { count: options.unreadCount ?? state.items.filter(n => n.readAt === null).length } })
    }
    if (url.pathname === '/api/notifications' && call.method === 'GET') {
      if (options.failList) return apiErrorResponse(500, 'INTERNAL_ERROR')
      const unreadOnly = url.searchParams.get('status') === 'unread'
      const data = state.items.filter(n => !unreadOnly || n.readAt === null)
      const totalPages = options.totalPages ?? 1
      return jsonResponse(200, { data, meta: { page: Number(url.searchParams.get('page') ?? '1'), limit: 20, total: data.length, totalPages } })
    }
    if (url.pathname === '/api/notifications/read-all') {
      state.items = state.items.map(n => ({ ...n, readAt: n.readAt ?? '2026-12-03T00:00:00.000Z' }))
      return new Response(null, { status: 204 })
    }
    const read = url.pathname.match(/^\/api\/notifications\/([^/]+)\/read$/)
    if (read) {
      state.items = state.items.map(n => (n.id === read[1] ? { ...n, readAt: n.readAt ?? '2026-12-03T00:00:00.000Z' } : n))
      return new Response(null, { status: 204 })
    }
    // Trang đích sau khi bấm vào thông báo: chỉ cần không lỗi.
    return apiErrorResponse(404, 'NOT_FOUND')
  })
  return { state, ...stub }
}

const writes = (calls: FetchCall[]) => calls.filter(call => call.method !== 'GET')

async function open(options: Options = {}) {
  const server = fakeServer(options)
  renderWithProviders(<App />, { entries: ['/notifications'] })
  await screen.findByRole('heading', { level: 1, name: 'Thông báo' })
  await waitFor(() => expect(screen.queryByText('Đang tải thông báo…')).not.toBeInTheDocument())
  return server
}

describe('chuông thông báo trên thanh đầu trang', () => {
  it('có số chưa đọc trong tên truy cập; không có số khi bằng 0', async () => {
    await open({ items: [item(1), item(2)] })
    expect(await screen.findByRole('link', { name: 'Thông báo, 2 chưa đọc' })).toHaveAttribute('href', '/notifications')
  })

  it('không còn thông báo chưa đọc: chỉ có chữ "Thông báo", không có số', async () => {
    await open({ items: [item(1, { readAt: '2026-12-02T00:00:00.000Z' })] })
    expect(await screen.findByRole('link', { name: 'Thông báo' })).toBeInTheDocument()
  })

  it('từ 100 trở lên hiện 99+', async () => {
    await open({ unreadCount: 150 })
    const bell = await screen.findByRole('link', { name: 'Thông báo, 150 chưa đọc' })
    expect(within(bell).getByText('99+')).toBeInTheDocument()
  })
})

describe('trang Thông báo', () => {
  it('hiện danh sách: câu mô tả theo loại, tên dự án, thông báo chưa đọc có nhãn cho trình đọc màn hình', async () => {
    const { calls } = await open()
    const list = screen.getByRole('list', { name: 'Danh sách thông báo' })
    expect(within(list).getByText(/an@example.test đã giao cho bạn công việc “Việc 1”/)).toBeInTheDocument()
    expect(within(list).getByText(/an@example.test đã bình luận về công việc “Việc 2”/)).toBeInTheDocument()
    expect(within(list).getAllByText(/Dự án Dự án A/)).toHaveLength(2)
    expect(within(list).getAllByText(/Chưa đọc:/)).toHaveLength(1)
    expect(calls.find(call => call.url.startsWith('/api/notifications?'))!.url).toBe('/api/notifications?page=1&limit=20&status=all')
  })

  it('bộ lọc "Chưa đọc" gửi status=unread', async () => {
    const user = userEvent.setup()
    const { calls } = await open()
    await user.selectOptions(screen.getByLabelText('Hiển thị'), 'unread')
    await waitFor(() => expect(calls.at(-1)!.url).toContain('status=unread'))
    await waitFor(() => expect(within(screen.getByRole('list', { name: 'Danh sách thông báo' })).getAllByRole('listitem')).toHaveLength(1))
  })

  it('bấm vào thông báo chưa đọc: gửi POST read kèm CSRF và đi tới công việc', async () => {
    const user = userEvent.setup()
    const { calls } = await open()
    await user.click(screen.getByRole('link', { name: /Việc 1/ }))
    await waitFor(() => expect(writes(calls)).toHaveLength(1))
    expect(writes(calls)[0]!.url).toBe('/api/notifications/88888888-8888-4888-8888-000000000001/read')
    expect(writes(calls)[0]!.headers['X-CSRF-Token']).toBe(session.csrfToken)
    expect(writes(calls)[0]!.body).toEqual({})
  })

  it('bấm vào thông báo đã đọc: không gửi thêm yêu cầu ghi', async () => {
    const user = userEvent.setup()
    const { calls } = await open()
    await user.click(screen.getByRole('link', { name: /Việc 2/ }))
    expect(writes(calls)).toHaveLength(0)
  })

  it('"Đánh dấu tất cả đã đọc": gửi POST read-all và số chưa đọc về 0', async () => {
    const user = userEvent.setup()
    const { calls } = await open()
    await user.click(screen.getByRole('button', { name: 'Đánh dấu tất cả đã đọc' }))
    await waitFor(() => expect(writes(calls)).toHaveLength(1))
    expect(writes(calls)[0]!.url).toBe('/api/notifications/read-all')
    expect(await screen.findByRole('link', { name: 'Thông báo' })).toBeInTheDocument()
  })

  it('không có thông báo: trạng thái trống; lọc chưa đọc trống có chữ riêng', async () => {
    const user = userEvent.setup()
    await open({ items: [] })
    expect(screen.getByText('Chưa có thông báo nào')).toBeInTheDocument()
    await user.selectOptions(screen.getByLabelText('Hiển thị'), 'unread')
    expect(await screen.findByText('Không có thông báo chưa đọc')).toBeInTheDocument()
  })

  it('lỗi tải danh sách: hiện nút Thử lại', async () => {
    fakeServer({ failList: true })
    renderWithProviders(<App />, { entries: ['/notifications'] })
    expect(await screen.findByRole('button', { name: /Thử lại/ })).toBeInTheDocument()
  })

  it('đổi bộ lọc khi đang ở trang 2: quay về trang 1', async () => {
    const user = userEvent.setup()
    const { calls } = await open({ totalPages: 3 })
    await user.click(screen.getByRole('button', { name: 'Trang sau' }))
    await waitFor(() => expect(calls.at(-1)!.url).toContain('page=2'))
    await user.selectOptions(screen.getByLabelText('Hiển thị'), 'unread')
    await waitFor(() => expect(calls.at(-1)!.url).toContain('page=1&limit=20&status=unread'))
  })

  it('phân trang: Trang sau gửi page=2', async () => {
    const user = userEvent.setup()
    const { calls } = await open({ totalPages: 3 })
    expect(screen.getByText('Trang 1 / 3')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Trang sau' }))
    await waitFor(() => expect(calls.at(-1)!.url).toContain('page=2'))
  })
})
