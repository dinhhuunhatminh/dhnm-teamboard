import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import App from '@/app/App'
import { emptyActivityResponse, emptySummaryResponse, apiErrorResponse, jsonResponse, renderWithProviders, session, stubFetch, type FetchCall } from '@/test/utils'
import type { Workspace, WorkspaceRole } from '../workspaces/api'
import type { Project } from './api'

const WORKSPACE_ID = '00000000-0000-4000-8000-000000000001'
const PROJECT_ID = '44444444-4444-4444-8444-000000000001'
const ME = session.user

function project(over: Partial<Project> = {}): Project {
  return {
    id: PROJECT_ID,
    workspaceId: WORKSPACE_ID,
    name: 'Dự án A',
    description: 'Mô tả A',
    createdBy: { id: ME.id, email: ME.email },
    archivedAt: null,
    effectiveArchived: false,
    version: 1,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...over,
  }
}

type Options = { archivedWorkspace?: boolean; failList?: boolean; projects?: Project[]; failProjectDetail?: Response }

// Server giả có trạng thái cho luồng project qua App thật. Quy tắc quyền/version thật đã có test backend riêng;
// ở đây kiểm giao diện gửi đúng request (kể cả version và CSRF) và cập nhật đúng theo phản hồi.
function fakeServer(myRole: WorkspaceRole, options: Options = {}) {
  const state = {
    projects: options.projects ?? [project()],
    workspace: {
      id: WORKSPACE_ID,
      name: 'Nhóm Test',
      role: myRole,
      archivedAt: options.archivedWorkspace ? '2026-12-02T00:00:00.000Z' : null,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    } as Workspace,
    failNext: undefined as undefined | Response,
  }
  const effective = (item: Project): Project => ({
    ...item,
    effectiveArchived: item.archivedAt !== null || state.workspace.archivedAt !== null,
  })
  const page = (items: Project[], query: URLSearchParams) => {
    const p = Number(query.get('page') ?? '1')
    const limit = Number(query.get('limit') ?? '10')
    return jsonResponse(200, {
      data: items.slice((p - 1) * limit, p * limit),
      meta: { page: p, limit, total: items.length, totalPages: Math.ceil(items.length / limit) },
    })
  }

  const stub = stubFetch(call => {
    const url = new URL(call.url, 'http://x')
    const base = `/api/workspaces/${WORKSPACE_ID}`
    if (url.pathname.endsWith('/activity')) return emptyActivityResponse()
    if (url.pathname.endsWith('/summary')) return emptySummaryResponse()
    if (url.pathname === '/api/auth/session') return jsonResponse(200, { data: session })
    if (call.method !== 'GET' && call.headers['X-CSRF-Token'] !== session.csrfToken) return apiErrorResponse(403, 'CSRF_INVALID')

    if (url.pathname === '/api/workspaces') {
      return jsonResponse(200, { data: [], meta: { page: 1, limit: 10, total: 0, totalPages: 0 } })
    }
    if (url.pathname === base && call.method === 'GET') return jsonResponse(200, { data: state.workspace })
    if (url.pathname === `${base}/members` || url.pathname === `${base}/invitations` || url.pathname === `${base}/tasks` || /\/projects\/[^/]+\/tasks$/.test(url.pathname)) {
      return jsonResponse(200, { data: [], meta: { page: 1, limit: 10, total: 0, totalPages: 0 } })
    }

    if (url.pathname === `${base}/projects` && call.method === 'GET') {
      if (options.failList) return apiErrorResponse(500, 'INTERNAL_ERROR')
      const archive = url.searchParams.get('archive') ?? 'active'
      const q = (url.searchParams.get('q') ?? '').toLowerCase()
      const items = state.projects
        .map(effective)
        .filter(item => (archive === 'all' ? true : archive === 'archived' ? item.effectiveArchived : !item.effectiveArchived))
        .filter(item => item.name.toLowerCase().includes(q))
      return page(items, url.searchParams)
    }

    const oneMatch = url.pathname.match(new RegExp(`^${base}/projects/([^/]+)(/archive|/restore)?$`))
    if (oneMatch && call.method === 'GET') {
      if (options.failProjectDetail) return options.failProjectDetail
      const found = state.projects.find(item => item.id === oneMatch[1])
      return found ? jsonResponse(200, { data: effective(found) }) : apiErrorResponse(404, 'NOT_FOUND')
    }

    if (call.method !== 'GET' && state.failNext) {
      const failure = state.failNext
      state.failNext = undefined
      return failure
    }

    if (url.pathname === `${base}/projects` && call.method === 'POST') {
      const body = call.body as { name: string; description: string }
      const created = project({ id: `44444444-4444-4444-8444-${String(state.projects.length + 10).padStart(12, '0')}`, ...body })
      state.projects.unshift(created)
      return jsonResponse(201, { data: effective(created) })
    }
    if (oneMatch) {
      const target = state.projects.find(item => item.id === oneMatch[1])
      if (!target) return apiErrorResponse(404, 'NOT_FOUND')
      const body = call.body as { version: number; name?: string; description?: string }
      if (body.version !== target.version) return apiErrorResponse(409, 'VERSION_CONFLICT')
      if (oneMatch[2] === '/archive') target.archivedAt = '2026-12-03T00:00:00.000Z'
      else if (oneMatch[2] === '/restore') target.archivedAt = null
      else {
        if (body.name !== undefined) target.name = body.name
        if (body.description !== undefined) target.description = body.description
      }
      target.version += 1
      return jsonResponse(200, { data: effective(target) })
    }
    return apiErrorResponse(404, 'NOT_FOUND')
  })
  return { state, ...stub }
}

const writes = (calls: FetchCall[]) => calls.filter(call => call.method !== 'GET')

async function openWorkspace(role: WorkspaceRole, options: Options = {}) {
  const server = fakeServer(role, options)
  renderWithProviders(<App />, { entries: [`/workspaces/${WORKSPACE_ID}`] })
  await screen.findByRole('heading', { name: 'Dự án' })
  // Tiêu đề hiện trước danh sách: đợi tải xong để các kiểm tra sau không chạy khi còn đang tải.
  await waitFor(() => expect(screen.queryByText('Đang tải danh sách dự án…')).not.toBeInTheDocument())
  return server
}

async function openProject(role: WorkspaceRole, options: Options = {}) {
  const server = fakeServer(role, options)
  renderWithProviders(<App />, { entries: [`/workspaces/${WORKSPACE_ID}/projects/${PROJECT_ID}`] })
  await screen.findByRole('heading', { level: 1 })
  return server
}

const projectList = () => screen.getByRole('list', { name: 'Danh sách dự án' })

describe('mục Dự án trong trang nhóm', () => {
  it('hiện danh sách, gọi API với page=1, limit=10, archive=active và link tới trang chi tiết', async () => {
    const { calls } = await openWorkspace('member')
    const link = within(projectList()).getByRole('link', { name: 'Dự án A' })
    expect(link).toHaveAttribute('href', `/workspaces/${WORKSPACE_ID}/projects/${PROJECT_ID}`)
    expect(within(projectList()).getByText('Mô tả A')).toBeInTheDocument()
    const call = calls.find(item => item.url.includes('/projects'))!
    expect(call.url).toBe(`/api/workspaces/${WORKSPACE_ID}/projects?page=1&limit=10&archive=active`)
  })

  it.each(['member', 'viewer'] as const)('%s chỉ xem: không có form tạo dự án', async role => {
    await openWorkspace(role)
    expect(screen.queryByRole('button', { name: 'Tạo dự án' })).not.toBeInTheDocument()
    expect(screen.queryByText('Tạo dự án mới')).not.toBeInTheDocument()
  })

  it.each(['owner', 'admin'] as const)('%s thấy form tạo dự án', async role => {
    await openWorkspace(role)
    expect(screen.getByRole('button', { name: 'Tạo dự án' })).toBeInTheDocument()
  })

  it('nhóm đã lưu trữ: không có form tạo, danh sách mặc định rỗng và gợi ý xem dự án cũ', async () => {
    await openWorkspace('owner', { archivedWorkspace: true })
    expect(await screen.findByText('Chưa có dự án nào')).toBeInTheDocument()
    expect(screen.getByText(/Chọn “Tất cả” hoặc “Đã lưu trữ”/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Tạo dự án' })).not.toBeInTheDocument()
  })

  it('danh sách rỗng hiện trạng thái trống', async () => {
    await openWorkspace('member', { projects: [] })
    expect(await screen.findByText('Chưa có dự án nào')).toBeInTheDocument()
  })

  it('lỗi tải hiện thông báo kèm nút thử lại, không hiện chữ thô của server', async () => {
    const server = fakeServer('member', { failList: true })
    renderWithProviders(<App />, { entries: [`/workspaces/${WORKSPACE_ID}`] })
    expect(await screen.findByText('Không tải được danh sách dự án')).toBeInTheDocument()
    expect(screen.queryByText('thông báo của server')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /thử lại/i })).toBeInTheDocument()
    expect(server.calls.length).toBeGreaterThan(0)
  })

  it('tìm theo tên gửi tham số q; lọc "Đã lưu trữ" gửi archive=archived', async () => {
    const user = userEvent.setup()
    const { calls } = await openWorkspace('member', {
      projects: [project({ name: 'Marketing' }), project({ id: PROJECT_ID.replace(/1$/, '2'), name: 'Kỹ thuật' })],
    })
    await user.type(screen.getByLabelText('Tìm dự án'), 'kỹ')
    await user.click(screen.getByRole('button', { name: 'Tìm' }))
    await waitFor(() => expect(within(projectList()).queryByText('Marketing')).not.toBeInTheDocument())
    expect(within(projectList()).getByText('Kỹ thuật')).toBeInTheDocument()
    expect(calls.some(call => call.url.includes('q=k%E1%BB%B9'))).toBe(true)

    await user.selectOptions(screen.getByLabelText('Trạng thái dự án'), 'archived')
    await waitFor(() => expect(calls.some(call => call.url.includes('archive=archived'))).toBe(true))
  })

  it('phân trang: có nút Trang sau khi hơn 10 dự án và gửi page=2', async () => {
    const user = userEvent.setup()
    const many = Array.from({ length: 12 }, (_, i) =>
      project({ id: `44444444-4444-4444-8444-${String(100 + i).padStart(12, '0')}`, name: `Dự án ${i + 1}` }),
    )
    const { calls } = await openWorkspace('member', { projects: many })
    expect(screen.getByText('Trang 1 / 2')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Trang sau' }))
    await waitFor(() => expect(calls.some(call => call.url.includes('page=2'))).toBe(true))
    expect(await screen.findByText('Trang 2 / 2')).toBeInTheDocument()
  })
})

describe('tạo dự án', () => {
  it('gửi tên đã trim kèm CSRF, hiện dự án mới trong danh sách và xóa form', async () => {
    const user = userEvent.setup()
    const { calls } = await openWorkspace('owner')
    await user.type(screen.getByLabelText('Tên dự án'), '  Dự án B  ')
    await user.type(screen.getByLabelText('Mô tả'), 'Nội dung B')
    await user.click(screen.getByRole('button', { name: 'Tạo dự án' }))

    await waitFor(() => expect(within(projectList()).getByText('Dự án B')).toBeInTheDocument())
    const post = writes(calls)[0]!
    expect(post.method).toBe('POST')
    expect(post.url).toBe(`/api/workspaces/${WORKSPACE_ID}/projects`)
    expect(post.body).toEqual({ name: 'Dự án B', description: 'Nội dung B' })
    expect(post.headers['X-CSRF-Token']).toBe(session.csrfToken)
    expect(screen.getByLabelText('Tên dự án')).toHaveValue('')
  })

  it('tên rỗng: báo lỗi ngay ở form và KHÔNG gửi request', async () => {
    const user = userEvent.setup()
    const { calls } = await openWorkspace('owner')
    await user.click(screen.getByRole('button', { name: 'Tạo dự án' }))
    expect(await screen.findByText('Vui lòng nhập tên dự án.')).toBeInTheDocument()
    expect(writes(calls)).toHaveLength(0)
  })

  it('tên 101 ký tự bị chặn nhưng 100 emoji hợp lệ (đếm theo code point)', async () => {
    const user = userEvent.setup()
    const { calls } = await openWorkspace('owner')
    await user.click(screen.getByLabelText('Tên dự án'))
    await user.paste('a'.repeat(101))
    await user.click(screen.getByRole('button', { name: 'Tạo dự án' }))
    expect(await screen.findByText('Tên dự án tối đa 100 ký tự.')).toBeInTheDocument()
    expect(writes(calls)).toHaveLength(0)

    await user.clear(screen.getByLabelText('Tên dự án'))
    await user.paste('😀'.repeat(100))
    await user.click(screen.getByRole('button', { name: 'Tạo dự án' }))
    await waitFor(() => expect(writes(calls)).toHaveLength(1))
  })

  it('mô tả 2001 ký tự bị chặn, không gửi request', async () => {
    const user = userEvent.setup()
    const { calls } = await openWorkspace('owner')
    await user.type(screen.getByLabelText('Tên dự án'), 'Có tên')
    await user.click(screen.getByLabelText('Mô tả'))
    await user.paste('m'.repeat(2001))
    await user.click(screen.getByRole('button', { name: 'Tạo dự án' }))
    expect(await screen.findByText('Mô tả tối đa 2.000 ký tự.')).toBeInTheDocument()
    expect(writes(calls)).toHaveLength(0)
  })

  it('bị 403 (quyền vừa đổi): báo lỗi tiếng Việt, giữ nội dung đã gõ', async () => {
    const user = userEvent.setup()
    const server = await openWorkspace('owner')
    server.state.failNext = apiErrorResponse(403, 'FORBIDDEN')
    await user.type(screen.getByLabelText('Tên dự án'), 'Dự án B')
    await user.click(screen.getByRole('button', { name: 'Tạo dự án' }))
    expect(await screen.findByText(/Bạn không có quyền tạo dự án/)).toBeInTheDocument()
    expect(screen.queryByText('thông báo của server')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Tên dự án')).toHaveValue('Dự án B')
  })

  it('mất mạng: báo không kết nối được, không giả vờ đã tạo', async () => {
    const user = userEvent.setup()
    const server = await openWorkspace('owner')
    server.mock.mockImplementationOnce(async () => {
      throw new TypeError('Failed to fetch')
    })
    await user.type(screen.getByLabelText('Tên dự án'), 'Dự án B')
    await user.click(screen.getByRole('button', { name: 'Tạo dự án' }))
    expect(await screen.findByText(/Không kết nối được máy chủ/)).toBeInTheDocument()
    expect(within(projectList()).queryByText('Dự án B')).not.toBeInTheDocument()
  })

  it('bấm nhanh hai lần chỉ gửi một request', async () => {
    const user = userEvent.setup()
    const { calls } = await openWorkspace('owner')
    await user.type(screen.getByLabelText('Tên dự án'), 'Dự án B')
    const button = screen.getByRole('button', { name: 'Tạo dự án' })
    await user.dblClick(button)
    await waitFor(() => expect(writes(calls).length).toBeGreaterThan(0))
    expect(writes(calls)).toHaveLength(1)
  })
})

describe('trang chi tiết dự án', () => {
  it('hiện tên, mô tả, người tạo; member chỉ xem (không có form sửa, lưu trữ)', async () => {
    await openProject('member')
    expect(screen.getByRole('heading', { level: 1, name: 'Dự án A' })).toBeInTheDocument()
    expect(screen.getByText('Mô tả A')).toBeInTheDocument()
    expect(screen.getByText(/Tạo bởi an@example.com/)).toBeInTheDocument()
    expect(screen.getByText(/chỉ xem được dự án/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Lưu thay đổi' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Lưu trữ dự án' })).not.toBeInTheDocument()
  })

  it('không tìm thấy dự án (404): thông báo chung, không lộ gì thêm', async () => {
    const server = fakeServer('member')
    renderWithProviders(<App />, { entries: [`/workspaces/${WORKSPACE_ID}/projects/${'4'.repeat(8)}-4444-4444-8444-444444444444`] })
    expect(await screen.findByText('Không tìm thấy dự án')).toBeInTheDocument()
    expect(server.calls.length).toBeGreaterThan(0)
  })

  it('lỗi tải (500): hiện thông báo kèm nút thử lại, không hiện chữ thô', async () => {
    await (async () => {
      fakeServer('member', { failProjectDetail: apiErrorResponse(500, 'INTERNAL_ERROR') })
      renderWithProviders(<App />, { entries: [`/workspaces/${WORKSPACE_ID}/projects/${PROJECT_ID}`] })
    })()
    expect(await screen.findByText('Không tải được dự án', {}, { timeout: 4000 })).toBeInTheDocument()
    expect(screen.queryByText('thông báo của server')).not.toBeInTheDocument()
  })

  it('owner sửa tên: gửi version ĐANG THẤY kèm CSRF, hiện dữ liệu server trả về (version mới)', async () => {
    const user = userEvent.setup()
    const { calls } = await openProject('owner')
    const name = screen.getByLabelText('Tên dự án')
    await user.clear(name)
    await user.type(name, '  Tên mới  ')
    await user.click(screen.getByRole('button', { name: 'Lưu thay đổi' }))

    await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: 'Tên mới' })).toBeInTheDocument())
    const patch = writes(calls)[0]!
    expect(patch.method).toBe('PATCH')
    expect(patch.body).toEqual({ version: 1, name: 'Tên mới', description: 'Mô tả A' })
    expect(patch.headers['X-CSRF-Token']).toBe(session.csrfToken)
    expect(screen.getByLabelText('Tên dự án')).toHaveValue('Tên mới')
  })

  it('sửa liên tiếp: lần hai dùng version mới do server trả về (không tự đoán)', async () => {
    const user = userEvent.setup()
    const { calls } = await openProject('admin')
    const name = screen.getByLabelText('Tên dự án')
    await user.clear(name)
    await user.type(name, 'Lần một')
    await user.click(screen.getByRole('button', { name: 'Lưu thay đổi' }))
    await screen.findByRole('heading', { level: 1, name: 'Lần một' })

    await user.clear(screen.getByLabelText('Tên dự án'))
    await user.type(screen.getByLabelText('Tên dự án'), 'Lần hai')
    await user.click(screen.getByRole('button', { name: 'Lưu thay đổi' }))
    await screen.findByRole('heading', { level: 1, name: 'Lần hai' })
    expect(writes(calls).map(call => (call.body as { version: number }).version)).toEqual([1, 2])
  })

  it('tên rỗng khi sửa: báo lỗi ngay, không gửi request', async () => {
    const user = userEvent.setup()
    const { calls } = await openProject('owner')
    await user.clear(screen.getByLabelText('Tên dự án'))
    await user.click(screen.getByRole('button', { name: 'Lưu thay đổi' }))
    expect(await screen.findByText('Vui lòng nhập tên dự án.')).toBeInTheDocument()
    expect(writes(calls)).toHaveLength(0)
  })

  it('XUNG ĐỘT version: báo rõ, GIỮ nội dung đang gõ, tải bản mới; lưu lại dùng version mới', async () => {
    const user = userEvent.setup()
    const server = await openProject('owner')
    // Người khác vừa sửa ở nơi khác: server đã ở version 2 với tên khác.
    server.state.projects[0]!.name = 'Bản của người khác'
    server.state.projects[0]!.version = 2

    const name = screen.getByLabelText('Tên dự án')
    await user.clear(name)
    await user.type(name, 'Bản của tôi')
    await user.click(screen.getByRole('button', { name: 'Lưu thay đổi' }))

    expect(await screen.findByText(/vừa được người khác thay đổi/)).toBeInTheDocument()
    // Nội dung đang gõ không bị xóa.
    expect(screen.getByLabelText('Tên dự án')).toHaveValue('Bản của tôi')
    // Bản mới nhất đã được tải về và hiện ở tiêu đề.
    await screen.findByRole('heading', { level: 1, name: 'Bản của người khác' })
    expect(screen.getByRole('button', { name: 'Dùng bản mới nhất' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Lưu thay đổi' }))
    await screen.findByRole('heading', { level: 1, name: 'Bản của tôi' })
    const versions = writes(server.calls).map(call => (call.body as { version: number }).version)
    expect(versions).toEqual([1, 2])
    expect(screen.queryByRole('button', { name: 'Dùng bản mới nhất' })).not.toBeInTheDocument()
  })

  it('XUNG ĐỘT: "Dùng bản mới nhất" bỏ thay đổi của tôi và điền lại form bằng bản server', async () => {
    const user = userEvent.setup()
    const server = await openProject('owner')
    server.state.projects[0]!.name = 'Bản của người khác'
    server.state.projects[0]!.version = 2

    await user.clear(screen.getByLabelText('Tên dự án'))
    await user.type(screen.getByLabelText('Tên dự án'), 'Bản của tôi')
    await user.click(screen.getByRole('button', { name: 'Lưu thay đổi' }))
    await screen.findByRole('heading', { level: 1, name: 'Bản của người khác' })

    await user.click(screen.getByRole('button', { name: 'Dùng bản mới nhất' }))
    expect(screen.getByLabelText('Tên dự án')).toHaveValue('Bản của người khác')
    expect(screen.queryByRole('button', { name: 'Dùng bản mới nhất' })).not.toBeInTheDocument()
  })

  it('người khác vừa lưu trữ dự án (PROJECT_ARCHIVED): báo rõ và giao diện khớp lại (form sửa biến mất)', async () => {
    const user = userEvent.setup()
    const server = await openProject('owner')
    server.state.projects[0]!.archivedAt = '2026-12-03T00:00:00.000Z'
    server.state.failNext = apiErrorResponse(409, 'PROJECT_ARCHIVED')
    await user.type(screen.getByLabelText('Tên dự án'), ' thêm')
    await user.click(screen.getByRole('button', { name: 'Lưu thay đổi' }))
    expect(await screen.findByText(/Dự án đã được lưu trữ \(có thể do người khác/)).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Lưu thay đổi' })).not.toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'Khôi phục dự án' })).toBeInTheDocument()
  })

  it('lưu trữ: hỏi xác nhận, gửi version đang thấy, rồi hiện nhãn đã lưu trữ và nút khôi phục', async () => {
    const user = userEvent.setup()
    const { calls } = await openProject('owner')
    await user.click(screen.getByRole('button', { name: 'Lưu trữ dự án' }))
    expect(writes(calls)).toHaveLength(0)
    expect(screen.getByText('Lưu trữ dự án “Dự án A”?')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Xác nhận lưu trữ' }))

    expect(await screen.findByRole('button', { name: 'Khôi phục dự án' })).toBeInTheDocument()
    const post = writes(calls)[0]!
    expect(post.url).toBe(`/api/workspaces/${WORKSPACE_ID}/projects/${PROJECT_ID}/archive`)
    expect(post.body).toEqual({ version: 1 })
    expect(post.headers['X-CSRF-Token']).toBe(session.csrfToken)
    expect(screen.getByText('Đã lưu trữ', { selector: 'span' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Lưu thay đổi' })).not.toBeInTheDocument()
  })

  it('lưu trữ SAU KHI đã sửa: gửi version mới (2) do server trả về, không dùng version cũ', async () => {
    const user = userEvent.setup()
    const { calls } = await openProject('owner')
    await user.clear(screen.getByLabelText('Tên dự án'))
    await user.type(screen.getByLabelText('Tên dự án'), 'Đã sửa')
    await user.click(screen.getByRole('button', { name: 'Lưu thay đổi' }))
    await screen.findByRole('heading', { level: 1, name: 'Đã sửa' })

    await user.click(screen.getByRole('button', { name: 'Lưu trữ dự án' }))
    await user.click(screen.getByRole('button', { name: 'Xác nhận lưu trữ' }))
    await screen.findByRole('button', { name: 'Khôi phục dự án' })
    expect(writes(calls).map(call => (call.body as { version: number }).version)).toEqual([1, 2])

    await user.click(screen.getByRole('button', { name: 'Khôi phục dự án' }))
    await screen.findByRole('button', { name: 'Lưu thay đổi' })
    expect(writes(calls).map(call => (call.body as { version: number }).version)).toEqual([1, 2, 3])
  })

  it('hủy xác nhận lưu trữ thì không gửi gì', async () => {
    const user = userEvent.setup()
    const { calls } = await openProject('owner')
    await user.click(screen.getByRole('button', { name: 'Lưu trữ dự án' }))
    await user.click(screen.getByRole('button', { name: 'Hủy' }))
    expect(writes(calls)).toHaveLength(0)
    expect(screen.getByRole('button', { name: 'Lưu trữ dự án' })).toBeInTheDocument()
  })

  it('khôi phục: gửi version đang thấy, form sửa quay lại', async () => {
    const user = userEvent.setup()
    const { calls } = await openProject('admin', { projects: [project({ archivedAt: '2026-12-03T00:00:00.000Z', version: 3 })] })
    expect(screen.queryByRole('button', { name: 'Lưu thay đổi' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Khôi phục dự án' }))
    expect(await screen.findByRole('button', { name: 'Lưu thay đổi' })).toBeInTheDocument()
    const post = writes(calls)[0]!
    expect(post.url).toContain('/restore')
    expect(post.body).toEqual({ version: 3 })
  })

  it('member không thấy nút khôi phục dù dự án đã lưu trữ', async () => {
    await openProject('member', { projects: [project({ archivedAt: '2026-12-03T00:00:00.000Z' })] })
    expect(screen.queryByRole('button', { name: 'Khôi phục dự án' })).not.toBeInTheDocument()
    expect(screen.getByText('Đã lưu trữ', { selector: 'span' })).toBeInTheDocument()
  })

  it('nhóm đã lưu trữ: không có form sửa, không có nút lưu trữ/khôi phục, có ghi chú', async () => {
    await openProject('owner', { archivedWorkspace: true })
    expect(screen.getByText(/Nhóm này đã được lưu trữ nên không thể chỉnh sửa dự án/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Lưu thay đổi' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Lưu trữ dự án' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Khôi phục dự án' })).not.toBeInTheDocument()
  })

  it('lưu trữ bị 403 (quyền vừa đổi): báo lỗi tiếng Việt', async () => {
    const user = userEvent.setup()
    const server = await openProject('owner')
    server.state.failNext = apiErrorResponse(403, 'FORBIDDEN')
    await user.click(screen.getByRole('button', { name: 'Lưu trữ dự án' }))
    await user.click(screen.getByRole('button', { name: 'Xác nhận lưu trữ' }))
    expect(await screen.findByText(/Bạn không có quyền lưu trữ dự án/)).toBeInTheDocument()
  })
})
