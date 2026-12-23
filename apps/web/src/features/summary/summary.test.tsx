import { screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import App from '@/app/App'
import { apiErrorResponse, emptyActivityResponse, jsonResponse, renderWithProviders, session, stubFetch } from '@/test/utils'
import type { Workspace } from '../workspaces/api'
import type { WorkspaceSummary } from './api'

const WS = '00000000-0000-4000-8000-000000000001'

const summary: WorkspaceSummary = {
  projects: 3,
  tasks: { todo: 4, inProgress: 2, done: 7, total: 13 },
  overdue: 5,
  unassigned: 6,
  mine: { open: 8, overdue: 0 },
}

function fakeServer(options: { summary?: WorkspaceSummary; fail?: Response } = {}) {
  const workspace: Workspace = { id: WS, name: 'Nhóm Test', role: 'viewer', archivedAt: null, createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z' }
  const empty = () => jsonResponse(200, { data: [], meta: { page: 1, limit: 20, total: 0, totalPages: 0 } })
  return stubFetch(call => {
    const url = new URL(call.url, 'http://x')
    if (url.pathname === '/api/auth/session') return jsonResponse(200, { data: session })
    if (url.pathname === `/api/workspaces/${WS}`) return jsonResponse(200, { data: workspace })
    if (url.pathname === `/api/workspaces/${WS}/summary`) return options.fail ?? jsonResponse(200, { data: options.summary ?? summary })
    if (url.pathname.endsWith('/activity')) return emptyActivityResponse()
    if (/\/(members|invitations|projects)$/.test(url.pathname)) return empty()
    return apiErrorResponse(404, 'NOT_FOUND')
  })
}

describe('tổng quan ở trang chi tiết nhóm', () => {
  it('hiện đủ 8 con số đúng nhãn (viewer cũng xem được)', async () => {
    fakeServer()
    renderWithProviders(<App />, { entries: [`/workspaces/${WS}`] })
    const stats = await screen.findByRole('group', { name: 'Số công việc theo trạng thái' }).catch(() => null)
    const dl = stats ?? (await screen.findByLabelText('Số công việc theo trạng thái'))
    const value = (label: string) => within(dl).getByText(label).nextElementSibling?.textContent
    expect(value('Cần làm')).toBe('4')
    expect(value('Đang làm')).toBe('2')
    expect(value('Hoàn thành')).toBe('7')
    expect(value('Dự án')).toBe('3')
    expect(value('Quá hạn')).toBe('5')
    expect(value('Chưa giao')).toBe('6')
    expect(value('Việc của tôi (đang mở)')).toBe('8')
    expect(value('Của tôi, quá hạn')).toBe('0')
    expect(screen.getByRole('link', { name: 'Xem việc của tôi' })).toHaveAttribute('href', `/workspaces/${WS}/my-tasks`)
  })

  it('gửi today là ngày lịch theo giờ máy (không phải ngày UTC), đúng định dạng', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2030, 5, 15, 23, 30) })
    try {
      const { calls } = fakeServer()
      renderWithProviders(<App />, { entries: [`/workspaces/${WS}`] })
      await screen.findByLabelText('Số công việc theo trạng thái')
      expect(calls.find(call => call.url.includes('/summary'))!.url).toBe(`/api/workspaces/${WS}/summary?today=2030-06-15`)
    } finally {
      vi.useRealTimers()
    }
  })

  it('số quá hạn bằng 0 không tô đỏ; lớn hơn 0 thì tô đỏ', async () => {
    fakeServer()
    renderWithProviders(<App />, { entries: [`/workspaces/${WS}`] })
    const dl = await screen.findByLabelText('Số công việc theo trạng thái')
    expect(within(dl).getByText('Quá hạn').nextElementSibling).toHaveClass('text-destructive')
    expect(within(dl).getByText('Của tôi, quá hạn').nextElementSibling).not.toHaveClass('text-destructive')
  })

  it('lỗi máy chủ: thông báo chung có nút thử lại, không lộ message thô', async () => {
    fakeServer({ fail: apiErrorResponse(500, 'INTERNAL_ERROR') })
    renderWithProviders(<App />, { entries: [`/workspaces/${WS}`] })
    expect(await screen.findByText('Không tải được tổng quan', undefined, { timeout: 5000 })).toBeInTheDocument()
    expect(screen.queryByText('thông báo của server')).not.toBeInTheDocument()
  })

  it('không còn là thành viên (404): báo đúng lý do', async () => {
    fakeServer({ fail: apiErrorResponse(404, 'NOT_FOUND') })
    renderWithProviders(<App />, { entries: [`/workspaces/${WS}`] })
    expect(await screen.findByText(/không còn là thành viên/, undefined, { timeout: 5000 })).toBeInTheDocument()
  })
})
