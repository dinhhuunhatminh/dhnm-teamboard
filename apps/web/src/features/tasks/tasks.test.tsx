import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import App from '@/app/App'
import { apiErrorResponse, jsonResponse, renderWithProviders, session, stubFetch, type FetchCall } from '@/test/utils'
import type { Project } from '../projects/api'
import type { Workspace, WorkspaceRole } from '../workspaces/api'
import type { Member } from '@teamboard/contracts'
import type { Task } from './api'

const WS = '00000000-0000-4000-8000-000000000001'
const PROJECT_ID = '44444444-4444-4444-8444-000000000001'
const TASK_ID = '55555555-5555-4555-8555-000000000001'
const ME = session.user
const OTHER = { id: '66666666-6666-4666-8666-000000000002', email: 'binh@example.test' }

function task(over: Partial<Task> = {}): Task {
  return {
    id: TASK_ID,
    workspaceId: WS,
    projectId: PROJECT_ID,
    projectName: 'Dự án A',
    title: 'Viết báo cáo',
    description: 'Mô tả việc',
    status: 'todo',
    createdBy: { id: ME.id, email: ME.email },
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

type Options = {
  archivedWorkspace?: boolean
  archivedProject?: boolean
  tasks?: Task[]
  total?: number
  failList?: boolean
}

// Server giả cho luồng công việc qua App thật. Quy tắc quyền/version/assignee thật đã có test backend riêng; ở đây
// kiểm giao diện gửi đúng request (tham số, version, CSRF) và hiển thị đúng theo phản hồi.
function fakeServer(myRole: WorkspaceRole, options: Options = {}) {
  const state = {
    tasks: options.tasks ?? [task()],
    failNext: undefined as undefined | Response,
    workspace: {
      id: WS,
      name: 'Nhóm Test',
      role: myRole,
      archivedAt: options.archivedWorkspace ? '2026-12-02T00:00:00.000Z' : null,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    } as Workspace,
  }
  const project: Project = {
    id: PROJECT_ID,
    workspaceId: WS,
    name: 'Dự án A',
    description: '',
    createdBy: { id: ME.id, email: ME.email },
    archivedAt: options.archivedProject ? '2026-12-02T00:00:00.000Z' : null,
    effectiveArchived: Boolean(options.archivedProject || options.archivedWorkspace),
    version: 1,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  }
  const members: Member[] = [
    { workspaceId: WS, user: { id: ME.id, email: ME.email }, role: myRole === 'viewer' ? 'viewer' : myRole, joinedAt: '2026-12-01T00:00:00.000Z' },
    { workspaceId: WS, user: OTHER, role: 'member', joinedAt: '2026-12-01T00:00:00.000Z' },
    { workspaceId: WS, user: { id: '77777777-7777-4777-8777-000000000003', email: 'xem@example.test' }, role: 'viewer', joinedAt: '2026-12-01T00:00:00.000Z' },
  ]
  const effective = (item: Task): Task => ({
    ...item,
    effectiveArchived: item.archivedAt !== null || project.effectiveArchived,
  })
  const page = (items: Task[], query: URLSearchParams) => {
    const p = Number(query.get('page') ?? '1')
    const limit = Number(query.get('limit') ?? '10')
    const total = options.total ?? items.length
    return jsonResponse(200, {
      data: items.map(effective),
      meta: { page: p, limit, total, totalPages: Math.ceil(total / limit) },
    })
  }

  const stub = stubFetch(call => {
    const url = new URL(call.url, 'http://x')
    const base = `/api/workspaces/${WS}`
    if (url.pathname === '/api/auth/session') return jsonResponse(200, { data: session })
    if (call.method !== 'GET' && call.headers['X-CSRF-Token'] !== session.csrfToken) return apiErrorResponse(403, 'CSRF_INVALID')
    if (call.method !== 'GET' && state.failNext) {
      const failure = state.failNext
      state.failNext = undefined
      return failure
    }
    if (url.pathname === '/api/workspaces') {
      return jsonResponse(200, { data: [], meta: { page: 1, limit: 10, total: 0, totalPages: 0 } })
    }
    if (url.pathname === base && call.method === 'GET') return jsonResponse(200, { data: state.workspace })
    if (url.pathname === `${base}/members`) {
      return jsonResponse(200, { data: members, meta: { page: 1, limit: 100, total: members.length, totalPages: 1 } })
    }
    if (url.pathname === `${base}/invitations`) {
      return jsonResponse(200, { data: [], meta: { page: 1, limit: 10, total: 0, totalPages: 0 } })
    }
    if (url.pathname === `${base}/projects` && call.method === 'GET') {
      return jsonResponse(200, { data: [project], meta: { page: 1, limit: 10, total: 1, totalPages: 1 } })
    }
    if (url.pathname === `${base}/projects/${PROJECT_ID}` && call.method === 'GET') {
      return jsonResponse(200, { data: project })
    }
    if (url.pathname === `${base}/projects/${PROJECT_ID}/tasks` && call.method === 'GET') {
      if (options.failList) return apiErrorResponse(500, 'INTERNAL_ERROR')
      return page(state.tasks, url.searchParams)
    }
    if (/\/comments$/.test(url.pathname)) {
      return jsonResponse(200, { data: [], meta: { page: 1, limit: 20, total: 0, totalPages: 0 } })
    }
    if (url.pathname === `${base}/tasks` && call.method === 'GET') return page(state.tasks, url.searchParams)
    if (url.pathname === `${base}/projects/${PROJECT_ID}/tasks` && call.method === 'POST') {
      const body = call.body as Omit<Task, 'id'> & { assigneeUserId: string | null }
      const created = task({
        id: `55555555-5555-4555-8555-${String(state.tasks.length + 10).padStart(12, '0')}`,
        title: body.title,
        description: body.description,
        status: body.status,
        dueDate: body.dueDate,
        assignee: body.assigneeUserId ? OTHER : null,
      })
      state.tasks.unshift(created)
      return jsonResponse(201, { data: effective(created) })
    }
    const one = url.pathname.match(new RegExp(`^${base}/tasks/([^/]+)(/archive|/restore)?$`))
    if (one) {
      const target = state.tasks.find(item => item.id === one[1])
      if (!target) return apiErrorResponse(404, 'NOT_FOUND')
      if (call.method === 'GET') return jsonResponse(200, { data: effective(target) })
      const body = call.body as { version: number } & Partial<Record<string, unknown>>
      if (body.version !== target.version) return apiErrorResponse(409, 'VERSION_CONFLICT')
      if (one[2] === '/archive') target.archivedAt = '2026-12-03T00:00:00.000Z'
      else if (one[2] === '/restore') target.archivedAt = null
      else {
        target.title = body.title as string
        target.description = body.description as string
        target.status = body.status as Task['status']
        target.dueDate = body.dueDate as string | null
        target.assignee = body.assigneeUserId ? OTHER : null
      }
      target.version += 1
      return jsonResponse(200, { data: effective(target) })
    }
    return apiErrorResponse(404, 'NOT_FOUND')
  })
  return { state, ...stub }
}

const writes = (calls: FetchCall[]) => calls.filter(call => call.method !== 'GET')
const taskGets = (calls: FetchCall[]) => calls.filter(call => call.method === 'GET' && /\/tasks\?/.test(call.url))

async function openProject(role: WorkspaceRole, options: Options = {}) {
  const server = fakeServer(role, options)
  renderWithProviders(<App />, { entries: [`/workspaces/${WS}/projects/${PROJECT_ID}`] })
  await screen.findByRole('heading', { name: 'Công việc' })
  await waitFor(() => expect(screen.queryByText(/Đang tải.*công việc/)).not.toBeInTheDocument())
  return server
}

async function openTask(role: WorkspaceRole, options: Options = {}) {
  const server = fakeServer(role, options)
  renderWithProviders(<App />, { entries: [`/workspaces/${WS}/tasks/${TASK_ID}`] })
  await screen.findByRole('heading', { level: 1, name: 'Viết báo cáo' })
  return server
}

describe('mục Công việc trong trang dự án', () => {
  it('hiện danh sách, gọi API với tham số mặc định và link tới trang chi tiết', async () => {
    const { calls } = await openProject('member')
    const list = screen.getByRole('list', { name: 'Danh sách công việc' })
    expect(within(list).getByRole('link', { name: 'Viết báo cáo' })).toHaveAttribute('href', `/workspaces/${WS}/tasks/${TASK_ID}`)
    expect(taskGets(calls)[0]!.url).toBe(
      `/api/workspaces/${WS}/projects/${PROJECT_ID}/tasks?page=1&limit=10&archive=active&sort=createdAt&order=desc`,
    )
  })

  it('tìm, lọc trạng thái, lọc người giao, sắp xếp đều gửi đúng tham số và về trang 1', async () => {
    const user = userEvent.setup()
    const { calls } = await openProject('member')
    await user.type(screen.getByLabelText('Tìm công việc'), 'báo{Enter}')
    await user.selectOptions(screen.getByLabelText('Lọc trạng thái'), 'done')
    await user.selectOptions(screen.getByLabelText('Lọc người được giao'), 'unassigned')
    await user.selectOptions(screen.getByLabelText('Sắp xếp theo'), 'dueDate')
    await user.selectOptions(screen.getByLabelText('Thứ tự'), 'asc')
    await waitFor(() => {
      const last = taskGets(calls).at(-1)!.url
      expect(last).toContain('q=b%C3%A1o')
      expect(last).toContain('status=done')
      expect(last).toContain('assignee=unassigned')
      expect(last).toContain('sort=dueDate')
      expect(last).toContain('order=asc')
      expect(last).toContain('page=1')
    })
  })

  it('phân trang gửi page kế tiếp', async () => {
    const user = userEvent.setup()
    const { calls } = await openProject('member', { total: 25 })
    expect(screen.getByText('Trang 1 / 3')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Trang sau' }))
    await waitFor(() => expect(taskGets(calls).at(-1)!.url).toContain('page=2'))
  })

  it('báo lỗi tải danh sách bằng ErrorState', async () => {
    fakeServer('member', { failList: true })
    renderWithProviders(<App />, { entries: [`/workspaces/${WS}/projects/${PROJECT_ID}`] })
    expect(await screen.findByRole('button', { name: /Thử lại/ })).toBeInTheDocument()
  })

  it('hiện "Quá hạn" cho việc quá hạn chưa xong và "Chưa giao" cho việc không có người nhận', async () => {
    await openProject('member', { tasks: [task({ dueDate: '2020-01-01' })] })
    expect(screen.getByText('Quá hạn')).toBeInTheDocument()
    expect(within(screen.getByRole('list', { name: 'Danh sách công việc' })).getByText(/Chưa giao/)).toBeInTheDocument()
    expect(screen.getByText(/Hạn 01\/01\/2020/)).toBeInTheDocument()
  })

  it('không đánh dấu quá hạn khi đã hoàn thành', async () => {
    await openProject('member', { tasks: [task({ dueDate: '2020-01-01', status: 'done' })] })
    expect(screen.queryByText('Quá hạn')).not.toBeInTheDocument()
  })

  it.each(['owner', 'admin', 'member'] as const)('%s thấy form tạo công việc', async role => {
    await openProject(role)
    expect(screen.getByRole('button', { name: 'Tạo công việc' })).toBeInTheDocument()
  })

  it('viewer không thấy form tạo công việc', async () => {
    await openProject('viewer')
    expect(screen.queryByRole('button', { name: 'Tạo công việc' })).not.toBeInTheDocument()
  })

  it('dự án đã lưu trữ hoặc nhóm đã lưu trữ thì không thấy form tạo', async () => {
    await openProject('owner', { archivedProject: true })
    expect(screen.queryByRole('button', { name: 'Tạo công việc' })).not.toBeInTheDocument()
  })

  it('tạo công việc: gửi đúng body, CSRF, đã cắt khoảng trắng, assignee null và dueDate null khi để trống', async () => {
    const user = userEvent.setup()
    const { calls } = await openProject('member')
    await user.type(screen.getByLabelText('Tiêu đề công việc'), '  Việc mới  ')
    await user.click(screen.getByRole('button', { name: 'Tạo công việc' }))
    await waitFor(() => expect(writes(calls)).toHaveLength(1))
    const post = writes(calls)[0]!
    expect(post.url).toBe(`/api/workspaces/${WS}/projects/${PROJECT_ID}/tasks`)
    expect(post.headers['X-CSRF-Token']).toBe(session.csrfToken)
    expect(post.body).toEqual({ title: 'Việc mới', description: '', status: 'todo', assigneeUserId: null, dueDate: null })
    expect(await screen.findByText('Việc mới')).toBeInTheDocument()
  })

  it('tạo có người giao và hạn: ô chọn người giao không chứa viewer', async () => {
    const user = userEvent.setup()
    const { calls } = await openProject('member')
    const select = await screen.findByLabelText('Người được giao')
    await waitFor(() => expect(within(select).getByRole('option', { name: /binh@example.test/ })).toBeInTheDocument())
    expect(within(select).queryByRole('option', { name: /xem@example.test/ })).not.toBeInTheDocument()
    await user.type(screen.getByLabelText('Tiêu đề công việc'), 'Việc B')
    await user.selectOptions(select, OTHER.id)
    await user.type(screen.getByLabelText('Hạn hoàn thành'), '2026-12-31')
    await user.selectOptions(screen.getByLabelText('Trạng thái công việc'), 'in_progress')
    await user.click(screen.getByRole('button', { name: 'Tạo công việc' }))
    await waitFor(() => expect(writes(calls)).toHaveLength(1))
    expect(writes(calls)[0]!.body).toEqual({
      title: 'Việc B',
      description: '',
      status: 'in_progress',
      assigneeUserId: OTHER.id,
      dueDate: '2026-12-31',
    })
  })

  it('chặn tiêu đề rỗng và quá 120 ký tự ngay ở form, không gọi API', async () => {
    const user = userEvent.setup()
    const { calls } = await openProject('member')
    await user.click(screen.getByRole('button', { name: 'Tạo công việc' }))
    expect(await screen.findByText('Vui lòng nhập tiêu đề công việc.')).toBeInTheDocument()
    await user.type(screen.getByLabelText('Tiêu đề công việc'), 'x'.repeat(121))
    await user.click(screen.getByRole('button', { name: 'Tạo công việc' }))
    expect(await screen.findByText('Tiêu đề tối đa 120 ký tự.')).toBeInTheDocument()
    expect(writes(calls)).toHaveLength(0)
  })

  it('tiêu đề đúng 120 ký tự (emoji) hợp lệ', async () => {
    const user = userEvent.setup()
    const { calls } = await openProject('member')
    await user.type(screen.getByLabelText('Tiêu đề công việc'), '😀'.repeat(120))
    await user.click(screen.getByRole('button', { name: 'Tạo công việc' }))
    await waitFor(() => expect(writes(calls)).toHaveLength(1))
  })

  it('lỗi ASSIGNEE_INVALID khi tạo: giữ nội dung đã gõ và báo lỗi', async () => {
    const user = userEvent.setup()
    const server = await openProject('member')
    server.state.failNext = apiErrorResponse(400, 'ASSIGNEE_INVALID')
    await user.type(screen.getByLabelText('Tiêu đề công việc'), 'Việc C')
    await user.click(screen.getByRole('button', { name: 'Tạo công việc' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.getByLabelText('Tiêu đề công việc')).toHaveValue('Việc C')
  })
})

describe('trang chi tiết công việc', () => {
  it('sửa: gửi version đang thấy kèm CSRF rồi hiện dữ liệu mới', async () => {
    const user = userEvent.setup()
    const { calls } = await openTask('member')
    const title = await screen.findByLabelText('Tiêu đề công việc')
    await user.clear(title)
    await user.type(title, 'Tên mới')
    await user.click(screen.getByRole('button', { name: 'Lưu thay đổi' }))
    await waitFor(() => expect(writes(calls)).toHaveLength(1))
    const patch = writes(calls)[0]!
    expect(patch.method).toBe('PATCH')
    expect(patch.headers['X-CSRF-Token']).toBe(session.csrfToken)
    expect(patch.body).toMatchObject({ version: 1, title: 'Tên mới' })
    expect(await screen.findByRole('heading', { level: 1, name: 'Tên mới' })).toBeInTheDocument()
  })

  it('sửa liên tiếp: lần sau gửi version mới lấy từ phản hồi, không tự cộng', async () => {
    const user = userEvent.setup()
    const { calls } = await openTask('member')
    for (const name of ['Lần một', 'Lần hai']) {
      const title = await screen.findByLabelText('Tiêu đề công việc')
      await user.clear(title)
      await user.type(title, name)
      await user.click(screen.getByRole('button', { name: 'Lưu thay đổi' }))
      await screen.findByRole('heading', { level: 1, name })
    }
    expect(writes(calls).map(call => (call.body as { version: number }).version)).toEqual([1, 2])
  })

  it('xung đột version: giữ chữ đang gõ, hiện banner, "Dùng bản mới nhất" dựng lại form', async () => {
    const user = userEvent.setup()
    const server = await openTask('member')
    const title = await screen.findByLabelText('Tiêu đề công việc')
    // Người khác đã sửa trước: version trên server đã lên 2.
    server.state.tasks[0]!.version = 2
    server.state.tasks[0]!.title = 'Bản của người khác'
    await user.clear(title)
    await user.type(title, 'Bản của tôi')
    await user.click(screen.getByRole('button', { name: 'Lưu thay đổi' }))
    expect(await screen.findByText(/vừa thay đổi ở nơi khác/)).toBeInTheDocument()
    expect(screen.getByLabelText('Tiêu đề công việc')).toHaveValue('Bản của tôi')
    await user.click(screen.getByRole('button', { name: 'Dùng bản mới nhất' }))
    await waitFor(() => expect(screen.getByLabelText('Tiêu đề công việc')).toHaveValue('Bản của người khác'))
    expect(screen.queryByText(/vừa thay đổi ở nơi khác/)).not.toBeInTheDocument()
  })

  it('lưu trữ: hỏi xác nhận, gửi version đang thấy, rồi hiện nút khôi phục và bỏ form sửa', async () => {
    const user = userEvent.setup()
    const { calls } = await openTask('member')
    await user.click(await screen.findByRole('button', { name: 'Lưu trữ công việc' }))
    expect(writes(calls)).toHaveLength(0)
    await user.click(screen.getByRole('button', { name: 'Xác nhận lưu trữ' }))
    await waitFor(() => expect(writes(calls)).toHaveLength(1))
    expect(writes(calls)[0]!.url).toBe(`/api/workspaces/${WS}/tasks/${TASK_ID}/archive`)
    expect(writes(calls)[0]!.body).toEqual({ version: 1 })
    expect(await screen.findByRole('button', { name: 'Khôi phục công việc' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Lưu thay đổi' })).not.toBeInTheDocument()
  })

  it('khôi phục gửi version hiện tại', async () => {
    const user = userEvent.setup()
    const { calls } = await openTask('member', { tasks: [task({ archivedAt: '2026-12-03T00:00:00.000Z', version: 4 })] })
    await user.click(await screen.findByRole('button', { name: 'Khôi phục công việc' }))
    await waitFor(() => expect(writes(calls)).toHaveLength(1))
    expect(writes(calls)[0]!.url).toBe(`/api/workspaces/${WS}/tasks/${TASK_ID}/restore`)
    expect(writes(calls)[0]!.body).toEqual({ version: 4 })
  })

  it('viewer chỉ xem: không có form sửa, lưu trữ hay khôi phục', async () => {
    await openTask('viewer')
    expect(screen.queryByRole('button', { name: 'Lưu thay đổi' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Lưu trữ công việc' })).not.toBeInTheDocument()
    expect(screen.getByText(/chỉ xem được công việc/)).toBeInTheDocument()
  })

  it('dự án đã lưu trữ: task chỉ xem, không khôi phục được, có thông báo', async () => {
    await openTask('owner', { archivedProject: true })
    expect(screen.queryByRole('button', { name: 'Lưu thay đổi' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Khôi phục công việc' })).not.toBeInTheDocument()
    expect(screen.getByText(/Dự án chứa công việc này đã được lưu trữ/)).toBeInTheDocument()
  })

  it('nhóm đã lưu trữ: chỉ xem', async () => {
    await openTask('owner', { archivedWorkspace: true })
    expect(screen.queryByRole('button', { name: 'Lưu thay đổi' })).not.toBeInTheDocument()
    expect(screen.getByText(/Nhóm này đã được lưu trữ/)).toBeInTheDocument()
  })

  it('công việc không tồn tại: hiện trạng thái không tìm thấy', async () => {
    fakeServer('member', { tasks: [] })
    renderWithProviders(<App />, { entries: [`/workspaces/${WS}/tasks/${TASK_ID}`] })
    expect(await screen.findByText('Không tìm thấy công việc')).toBeInTheDocument()
  })

  it('người được giao đã rời nhóm vẫn hiển thị trong form (currentAssignee) thay vì mất', async () => {
    const gone = { id: '88888888-8888-4888-8888-000000000004', email: 'da-roi@example.test' }
    await openTask('member', { tasks: [task({ assignee: gone })] })
    expect(await screen.findByRole('option', { name: /da-roi@example.test/ })).toBeInTheDocument()
  })
})

describe('trang "Việc của tôi"', () => {
  it('gọi API toàn nhóm với assignee=me và không cho đổi bộ lọc người giao', async () => {
    const server = fakeServer('member')
    renderWithProviders(<App />, { entries: [`/workspaces/${WS}/my-tasks`] })
    await screen.findByRole('heading', { level: 1, name: 'Việc của tôi' })
    await screen.findByRole('list', { name: 'Danh sách công việc' })
    const get = taskGets(server.calls)[0]!
    expect(get.url).toContain(`/api/workspaces/${WS}/tasks?`)
    expect(get.url).toContain('assignee=me')
    expect(screen.queryByLabelText('Lọc người được giao')).not.toBeInTheDocument()
    // Danh sách toàn nhóm hiện tên dự án chứa việc.
    expect(screen.getByText(/Dự án A/)).toBeInTheDocument()
  })
})
