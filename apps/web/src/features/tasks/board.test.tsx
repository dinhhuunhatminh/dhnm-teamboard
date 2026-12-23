import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import App from '@/app/App'
import { apiErrorResponse, jsonResponse, renderWithProviders, session, stubFetch, type FetchCall } from '@/test/utils'
import type { Project } from '../projects/api'
import type { Workspace, WorkspaceRole } from '../workspaces/api'
import type { Task, TaskStatus } from './api'

const WS = '00000000-0000-4000-8000-000000000001'
const PROJECT_ID = '44444444-4444-4444-8444-000000000001'
const ME = { id: session.user.id, email: session.user.email }

function task(id: string, title: string, status: TaskStatus, over: Partial<Task> = {}): Task {
  return {
    id: `55555555-5555-4555-8555-00000000000${id}`,
    workspaceId: WS,
    projectId: PROJECT_ID,
    projectName: 'Dự án A',
    title,
    description: '',
    status,
    createdBy: ME,
    assignee: null,
    dueDate: null,
    archivedAt: null,
    effectiveArchived: false,
    version: 1,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...over,
  }
}
const A = task('1', 'Việc A', 'todo')
const B = task('2', 'Việc B', 'todo')
const C = task('3', 'Việc C', 'todo')
const X = task('4', 'Việc X', 'in_progress')

type Options = { archivedProject?: boolean; tasks?: Task[]; failMove?: Response; total?: number }

// Server giả có trạng thái cho bảng: mỗi cột trả thẻ theo thứ tự mảng, move đặt lại đúng như backend.
function fakeServer(myRole: WorkspaceRole, options: Options = {}) {
  const state = { tasks: (options.tasks ?? [A, B, C, X]).map(item => ({ ...item })), failMove: options.failMove }
  const workspace: Workspace = {
    id: WS,
    name: 'Nhóm Test',
    role: myRole,
    archivedAt: null,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  }
  const project: Project = {
    id: PROJECT_ID,
    workspaceId: WS,
    name: 'Dự án A',
    description: '',
    createdBy: ME,
    archivedAt: options.archivedProject ? '2026-12-02T00:00:00.000Z' : null,
    effectiveArchived: Boolean(options.archivedProject),
    version: 1,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  }
  const stub = stubFetch(call => {
    const url = new URL(call.url, 'http://x')
    const base = `/api/workspaces/${WS}`
    if (url.pathname === '/api/auth/session') return jsonResponse(200, { data: session })
    if (call.method !== 'GET' && call.headers['X-CSRF-Token'] !== session.csrfToken) return apiErrorResponse(403, 'CSRF_INVALID')
    if (url.pathname === base) return jsonResponse(200, { data: workspace })
    if (url.pathname === `${base}/projects/${PROJECT_ID}`) return jsonResponse(200, { data: project })
    if (url.pathname === `${base}/projects/${PROJECT_ID}/tasks` && call.method === 'GET') {
      const status = url.searchParams.get('status')
      const items = state.tasks.filter(item => item.status === status)
      return jsonResponse(200, { data: items, meta: { page: 1, limit: 100, total: options.total ?? items.length, totalPages: 1 } })
    }
    const move = url.pathname.match(new RegExp(`^${base}/tasks/([^/]+)/move$`))
    if (move && call.method === 'POST') {
      if (state.failMove) {
        const failure = state.failMove
        state.failMove = undefined
        return failure
      }
      const body = call.body as { version: number; status: TaskStatus; afterTaskId: string | null }
      const target = state.tasks.find(item => item.id === move[1])
      if (!target) return apiErrorResponse(404, 'NOT_FOUND')
      if (target.version !== body.version) return apiErrorResponse(409, 'VERSION_CONFLICT')
      state.tasks = state.tasks.filter(item => item.id !== target.id)
      target.status = body.status
      target.version += 1
      const at = body.afterTaskId === null
        ? state.tasks.findIndex(item => item.status === body.status)
        : state.tasks.findIndex(item => item.id === body.afterTaskId) + 1
      state.tasks.splice(at === -1 ? state.tasks.length : at, 0, target)
      return jsonResponse(200, { data: target })
    }
    return apiErrorResponse(404, 'NOT_FOUND')
  })
  return { state, ...stub }
}

const writes = (calls: FetchCall[]) => calls.filter(call => call.method !== 'GET')
const column = (name: string) => screen.getByRole('list', { name: `Cột ${name}` })
const titles = (name: string) => within(column(name)).getAllByRole('listitem').map(item => within(item).getByRole('link').textContent)

async function open(role: WorkspaceRole, options: Options = {}) {
  const server = fakeServer(role, options)
  renderWithProviders(<App />, { entries: [`/workspaces/${WS}/projects/${PROJECT_ID}/board`] })
  await screen.findByRole('heading', { level: 1, name: /Bảng:/ })
  return server
}

describe('bảng Kanban', () => {
  it('hiện ba cột đúng thứ tự cột với số lượng; gọi API mỗi cột sort=position&asc, giới hạn 100', async () => {
    const { calls } = await open('member')
    expect(titles('Cần làm')).toEqual(['Việc A', 'Việc B', 'Việc C'])
    expect(titles('Đang làm')).toEqual(['Việc X'])
    expect(screen.getByText('Chưa có công việc')).toBeInTheDocument()
    expect(screen.getByLabelText('3 công việc')).toBeInTheDocument()
    const urls = calls.filter(call => call.url.includes('/tasks?')).map(call => call.url)
    expect(urls).toHaveLength(3)
    expect(urls.every(url => url.includes('sort=position') && url.includes('order=asc') && url.includes('limit=100'))).toBe(true)
  })

  it('nút Lên/Xuống: gửi đúng afterTaskId, version đang thấy, CSRF; thẻ đổi chỗ', async () => {
    const user = userEvent.setup()
    const { calls } = await open('member')
    await user.click(screen.getByRole('button', { name: 'Đưa “Việc C” lên trên' }))
    await waitFor(() => expect(writes(calls)).toHaveLength(1))
    expect(writes(calls)[0]!.url).toBe(`/api/workspaces/${WS}/tasks/${C.id}/move`)
    expect(writes(calls)[0]!.body).toEqual({ version: 1, status: 'todo', afterTaskId: A.id })
    expect(writes(calls)[0]!.headers['X-CSRF-Token']).toBe(session.csrfToken)
    await waitFor(() => expect(titles('Cần làm')).toEqual(['Việc A', 'Việc C', 'Việc B']))
  })

  it('gửi đúng version hiện tại của thẻ (không cố định bằng 1)', async () => {
    const user = userEvent.setup()
    const { calls } = await open('member', { tasks: [task('1', 'Việc A', 'todo', { version: 7 }), task('2', 'Việc B', 'todo', { version: 3 })] })
    await user.click(screen.getByRole('button', { name: 'Đưa “Việc B” lên trên' }))
    await waitFor(() => expect(writes(calls)).toHaveLength(1))
    expect(writes(calls)[0]!.body).toMatchObject({ version: 3 })
  })

  it('thẻ đầu cột không có nút Lên, thẻ cuối cột không có nút Xuống (bị khóa)', async () => {
    await open('member')
    expect(screen.getByRole('button', { name: 'Đưa “Việc A” lên trên' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Đưa “Việc C” xuống dưới' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Đưa “Việc A” xuống dưới' })).toBeEnabled()
  })

  it('chọn cột khác: thẻ xuống cuối cột đích với status mới', async () => {
    const user = userEvent.setup()
    const { calls } = await open('member')
    await user.selectOptions(screen.getByLabelText('Chuyển “Việc A” sang cột'), 'in_progress')
    await waitFor(() => expect(writes(calls)).toHaveLength(1))
    expect(writes(calls)[0]!.body).toEqual({ version: 1, status: 'in_progress', afterTaskId: X.id })
    await waitFor(() => expect(titles('Đang làm')).toEqual(['Việc X', 'Việc A']))
    expect(titles('Cần làm')).toEqual(['Việc B', 'Việc C'])
  })

  it('kéo thả một thẻ lên thẻ khác: chèn vào vị trí của thẻ đó', async () => {
    const { calls } = await open('member')
    const items = within(column('Cần làm')).getAllByRole('listitem')
    const dataTransfer = { setData: () => undefined, effectAllowed: '' }
    fireEvent.dragStart(items[2]!, { dataTransfer })
    fireEvent.dragOver(items[0]!, { dataTransfer })
    fireEvent.drop(items[0]!, { dataTransfer })
    await waitFor(() => expect(writes(calls)).toHaveLength(1))
    // Kéo C lên đầu cột: không có thẻ đứng trước.
    expect(writes(calls)[0]!.body).toEqual({ version: 1, status: 'todo', afterTaskId: null })
    await waitFor(() => expect(titles('Cần làm')).toEqual(['Việc C', 'Việc A', 'Việc B']))
  })

  it('kéo thả vào khoảng trống của cột khác: xuống cuối cột đó', async () => {
    const { calls } = await open('member')
    const card = within(column('Cần làm')).getAllByRole('listitem')[0]!
    const done = screen.getByRole('heading', { name: /Hoàn thành/ }).closest('section')!
    const dataTransfer = { setData: () => undefined, effectAllowed: '' }
    fireEvent.dragStart(card, { dataTransfer })
    fireEvent.drop(done, { dataTransfer })
    await waitFor(() => expect(writes(calls)).toHaveLength(1))
    expect(writes(calls)[0]!.body).toEqual({ version: 1, status: 'done', afterTaskId: null })
    await waitFor(() => expect(within(done).getByText('Việc A')).toBeInTheDocument())
  })

  it('server từ chối (409): thẻ trở về chỗ cũ và hiện thông báo', async () => {
    const user = userEvent.setup()
    const server = await open('member', { failMove: apiErrorResponse(409, 'VERSION_CONFLICT') })
    expect(server.state.failMove).toBeDefined()
    await user.click(screen.getByRole('button', { name: 'Đưa “Việc C” lên trên' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Bảng vừa được người khác thay đổi')
    await waitFor(() => expect(titles('Cần làm')).toEqual(['Việc A', 'Việc B', 'Việc C']))
  })

  it('viewer chỉ xem: không có nút, ô chọn hay kéo thả', async () => {
    const { calls } = await open('viewer')
    expect(screen.queryByRole('button', { name: /lên trên/ })).not.toBeInTheDocument()
    expect(screen.queryByLabelText(/sang cột/)).not.toBeInTheDocument()
    expect(screen.getByText(/chỉ xem được bảng/)).toBeInTheDocument()
    const card = within(column('Cần làm')).getAllByRole('listitem')[0]!
    expect(card).toHaveAttribute('draggable', 'false')
    expect(writes(calls)).toHaveLength(0)
  })

  it('dự án đã lưu trữ: bảng chỉ xem', async () => {
    await open('owner', { archivedProject: true })
    expect(screen.queryByRole('button', { name: /lên trên/ })).not.toBeInTheDocument()
    expect(screen.getByText(/Nhóm hoặc dự án đã được lưu trữ/)).toBeInTheDocument()
  })

  it('cột quá 100 thẻ: có ghi chú chỉ hiện 100 đầu', async () => {
    await open('member', { total: 250 })
    expect(screen.getAllByText('Chỉ hiện 100 công việc đầu của cột này.').length).toBeGreaterThan(0)
  })

  it('có liên kết từ trang dự án tới bảng', async () => {
    fakeServer('member')
    renderWithProviders(<App />, { entries: [`/workspaces/${WS}/projects/${PROJECT_ID}`] })
    expect(await screen.findByRole('link', { name: 'Xem dạng bảng' })).toHaveAttribute('href', `/workspaces/${WS}/projects/${PROJECT_ID}/board`)
  })
})
