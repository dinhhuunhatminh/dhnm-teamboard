import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import App from '@/app/App'
import { apiErrorResponse, jsonResponse, renderWithProviders, session, stubFetch } from '@/test/utils'
import type { Project } from '../projects/api'
import type { Task } from '../tasks/api'
import type { Workspace } from '../workspaces/api'
import type { ActivityItem } from './api'
import { describeActivity } from './describe'

const WS = '00000000-0000-4000-8000-000000000001'
const PROJECT_ID = '44444444-4444-4444-8444-000000000001'
const TASK_ID = '55555555-5555-4555-8555-000000000001'
const ME = { id: session.user.id, email: session.user.email }

describe('describeActivity (câu mô tả sự kiện)', () => {
  const d = (type: ActivityItem['type'], details: ActivityItem['details'] = {}) => describeActivity({ type, details })

  it('mô tả từng loại sự kiện bằng tiếng Việt, dùng tên trạng thái hiển thị', () => {
    expect(d('task_created')).toBe('đã tạo công việc')
    expect(d('status_changed', { from: 'todo', to: 'in_progress' })).toBe('đã chuyển trạng thái từ “Cần làm” sang “Đang làm”')
    expect(d('status_changed', { from: 'in_progress', to: 'done' })).toContain('“Hoàn thành”')
    expect(d('title_changed')).toBe('đã đổi tiêu đề')
    expect(d('description_changed')).toBe('đã sửa mô tả')
    expect(d('task_archived')).toBe('đã lưu trữ công việc')
    expect(d('task_restored')).toBe('đã khôi phục công việc')
    expect(d('comment_added')).toBe('đã bình luận')
    expect(d('attachment_added', { fileName: 'a.pdf' })).toBe('đã đính kèm tệp “a.pdf”')
    expect(d('attachment_removed', { fileName: 'a.pdf' })).toBe('đã xóa tệp “a.pdf”')
  })

  it('người được giao: giao mới, đổi người, bỏ giao', () => {
    expect(d('assignee_changed', { from: null, to: 'b@x.test' })).toBe('đã giao việc cho b@x.test')
    expect(d('assignee_changed', { from: 'b@x.test', to: 'c@x.test' })).toBe('đã đổi người được giao từ b@x.test sang c@x.test')
    expect(d('assignee_changed', { from: 'b@x.test', to: null })).toBe('đã bỏ giao việc (trước đó giao cho b@x.test)')
  })

  it('hạn: đổi ngày bằng cắt chuỗi (không lệch múi giờ), bỏ hạn', () => {
    expect(d('due_date_changed', { from: null, to: '2030-01-05' })).toBe('đã đặt hạn 05/01/2030')
    expect(d('due_date_changed', { from: '2030-01-05', to: null })).toBe('đã bỏ hạn (trước đó 05/01/2030)')
  })

  it('loại lạ hoặc thiếu chi tiết không làm vỡ', () => {
    expect(describeActivity({ type: 'loai_la' as ActivityItem['type'], details: {} })).toBe('đã có một thay đổi')
    expect(d('status_changed', {})).toContain('—')
  })
})

function item(over: Partial<ActivityItem> = {}): ActivityItem {
  return {
    id: '99999999-9999-4999-8999-000000000001',
    type: 'task_created',
    actor: ME,
    taskId: TASK_ID,
    taskTitle: 'Việc A',
    details: {},
    createdAt: '2026-12-01T08:00:00.000Z',
    ...over,
  }
}

type Options = { items?: ActivityItem[]; total?: number; fail?: boolean }

function fakeServer(options: Options = {}) {
  const workspace: Workspace = { id: WS, name: 'Nhóm Test', role: 'member', archivedAt: null, createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z' }
  const task: Task = {
    id: TASK_ID, workspaceId: WS, projectId: PROJECT_ID, projectName: 'Dự án A', title: 'Việc A', description: '', status: 'todo',
    createdBy: ME, assignee: null, dueDate: null, archivedAt: null, effectiveArchived: false, version: 1,
    createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z',
  }
  const project: Project = {
    id: PROJECT_ID, workspaceId: WS, name: 'Dự án A', description: '', createdBy: ME, archivedAt: null, effectiveArchived: false, version: 1,
    createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z',
  }
  const empty = (total = 0) => jsonResponse(200, { data: [], meta: { page: 1, limit: 20, total, totalPages: 0 } })
  return stubFetch(call => {
    const url = new URL(call.url, 'http://x')
    const base = `/api/workspaces/${WS}`
    if (url.pathname === '/api/auth/session') return jsonResponse(200, { data: session })
    if (url.pathname === base) return jsonResponse(200, { data: workspace })
    if (url.pathname === `${base}/tasks/${TASK_ID}`) return jsonResponse(200, { data: task })
    if (url.pathname === `${base}/projects/${PROJECT_ID}`) return jsonResponse(200, { data: project })
    if (url.pathname === `${base}/tasks/${TASK_ID}/activity` || url.pathname === `${base}/activity`) {
      if (options.fail) return apiErrorResponse(500, 'INTERNAL_ERROR')
      const page = Number(url.searchParams.get('page') ?? '1')
      const items = options.items ?? []
      const limit = Number(url.searchParams.get('limit') ?? '20')
      const total = options.total ?? items.length
      return jsonResponse(200, { data: items, meta: { page, limit, total, totalPages: Math.ceil(total / limit) } })
    }
    if (url.pathname === `${base}/tasks/${TASK_ID}/comments` || url.pathname === `${base}/tasks/${TASK_ID}/attachments`) return empty()
    if (/\/(members|invitations|projects)$/.test(url.pathname)) return empty()
    return apiErrorResponse(404, 'NOT_FOUND')
  })
}

describe('lịch sử hoạt động của công việc', () => {
  it('hiện từng sự kiện kèm người làm; gọi đúng đường dẫn và phân trang 20', async () => {
    const { calls } = fakeServer({
      items: [
        item({ id: '99999999-9999-4999-8999-000000000002', type: 'status_changed', details: { from: 'todo', to: 'done' }, actor: { id: 'x', email: 'binh@example.test' } }),
        item(),
      ],
    })
    renderWithProviders(<App />, { entries: [`/workspaces/${WS}/tasks/${TASK_ID}`] })
    const list = await screen.findByRole('list', { name: 'Lịch sử hoạt động của công việc' })
    expect(within(list).getByText('binh@example.test')).toBeInTheDocument()
    expect(within(list).getByText(/đã chuyển trạng thái từ “Cần làm” sang “Hoàn thành”/)).toBeInTheDocument()
    expect(within(list).getByText(/đã tạo công việc/)).toBeInTheDocument()
    expect(calls.find(call => call.url.includes(`/tasks/${TASK_ID}/activity`))!.url).toBe(`/api/workspaces/${WS}/tasks/${TASK_ID}/activity?page=1&limit=20`)
  })

  it('chưa có hoạt động: trạng thái trống', async () => {
    fakeServer({ items: [] })
    renderWithProviders(<App />, { entries: [`/workspaces/${WS}/tasks/${TASK_ID}`] })
    expect(await screen.findByText('Chưa có hoạt động nào.')).toBeInTheDocument()
  })

  it('tên tệp và tiêu đề có HTML hiển thị như chữ thường', async () => {
    fakeServer({ items: [item({ type: 'attachment_added', details: { fileName: '<img src=x onerror=alert(1)>.png' } })] })
    renderWithProviders(<App />, { entries: [`/workspaces/${WS}/tasks/${TASK_ID}`] })
    const list = await screen.findByRole('list', { name: 'Lịch sử hoạt động của công việc' })
    expect(within(list).getByText(/<img src=x onerror=alert\(1\)>\.png/)).toBeInTheDocument()
    expect(list.querySelector('img')).toBeNull()
  })

  it('nhiều trang: nút Trang sau tải trang 2', async () => {
    const user = userEvent.setup()
    const { calls } = fakeServer({ items: [item()], total: 45 })
    renderWithProviders(<App />, { entries: [`/workspaces/${WS}/tasks/${TASK_ID}`] })
    await screen.findByRole('list', { name: 'Lịch sử hoạt động của công việc' })
    expect(await screen.findByText('Trang 1 / 3')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Trang sau' }))
    await waitFor(() => expect(calls.some(call => call.url.endsWith('/activity?page=2&limit=20'))).toBe(true))
  })

  it('hai đầu phân trang: trang đầu khóa Trang trước, trang cuối khóa Trang sau', async () => {
    const user = userEvent.setup()
    fakeServer({ items: [item()], total: 25 })
    renderWithProviders(<App />, { entries: [`/workspaces/${WS}/tasks/${TASK_ID}`] })
    await screen.findByText('Trang 1 / 2')
    expect(screen.getByRole('button', { name: 'Trang trước' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Trang sau' }))
    await screen.findByText('Trang 2 / 2')
    expect(screen.getByRole('button', { name: 'Trang sau' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Trang trước' })).toBeEnabled()
  })

  it('lỗi tải: hiện thông báo chung có nút thử lại, không lộ message thô', async () => {
    fakeServer({ fail: true })
    renderWithProviders(<App />, { entries: [`/workspaces/${WS}/tasks/${TASK_ID}`] })
    expect(await screen.findByText('Không tải được lịch sử', undefined, { timeout: 5000 })).toBeInTheDocument()
    expect(screen.queryByText('thông báo của server')).not.toBeInTheDocument()
  })
})

describe('hoạt động gần đây của nhóm', () => {
  it('hiện sự kiện kèm liên kết tới công việc, gọi limit=10', async () => {
    const { calls } = fakeServer({ items: [item({ taskTitle: 'Việc quan trọng' })] })
    renderWithProviders(<App />, { entries: [`/workspaces/${WS}`] })
    const list = await screen.findByRole('list', { name: 'Hoạt động gần đây của nhóm' })
    expect(within(list).getByRole('link', { name: 'Việc quan trọng' })).toHaveAttribute('href', `/workspaces/${WS}/tasks/${TASK_ID}`)
    expect(calls.find(call => call.url.endsWith('/activity?page=1&limit=10'))).toBeDefined()
  })

  it('nhóm chưa có hoạt động: trạng thái trống', async () => {
    fakeServer({ items: [] })
    renderWithProviders(<App />, { entries: [`/workspaces/${WS}`] })
    expect(await screen.findByText('Chưa có hoạt động nào trong nhóm.')).toBeInTheDocument()
  })
})
