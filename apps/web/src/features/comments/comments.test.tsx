import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import App from '@/app/App'
import { emptyActivityResponse, emptySummaryResponse, apiErrorResponse, jsonResponse, renderWithProviders, session, stubFetch, type FetchCall } from '@/test/utils'
import type { Project } from '../projects/api'
import type { Task } from '../tasks/api'
import type { Workspace, WorkspaceRole } from '../workspaces/api'
import type { TaskComment } from './api'

const WS = '00000000-0000-4000-8000-000000000001'
const PROJECT_ID = '44444444-4444-4444-8444-000000000001'
const TASK_ID = '55555555-5555-4555-8555-000000000001'
const ME = { id: session.user.id, email: session.user.email }
const OTHER = { id: '66666666-6666-4666-8666-000000000002', email: 'binh@example.test' }

function comment(over: Partial<TaskComment> = {}): TaskComment {
  return {
    id: '77777777-7777-4777-8777-000000000001',
    taskId: TASK_ID,
    author: ME,
    body: 'Bình luận của tôi',
    editedAt: null,
    createdAt: '2026-12-01T08:00:00.000Z',
    ...over,
  }
}

type Options = { archivedTask?: boolean; archivedWorkspace?: boolean; comments?: TaskComment[]; total?: number; failList?: boolean }

// Server giả có trạng thái cho bình luận qua App thật. Quyền thật đã có test backend; ở đây kiểm giao diện gửi đúng
// request (nội dung đã cắt khoảng trắng, CSRF), ẩn/hiện nút theo vai trò và xử lý lỗi.
function fakeServer(myRole: WorkspaceRole, options: Options = {}) {
  const state = {
    comments: options.comments ?? [comment()],
    failNext: undefined as undefined | Response,
  }
  const workspace: Workspace = {
    id: WS,
    name: 'Nhóm Test',
    role: myRole,
    archivedAt: options.archivedWorkspace ? '2026-12-02T00:00:00.000Z' : null,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  }
  const task: Task = {
    id: TASK_ID,
    workspaceId: WS,
    projectId: PROJECT_ID,
    projectName: 'Dự án A',
    title: 'Việc cần bình luận',
    description: '',
    status: 'todo',
    createdBy: ME,
    assignee: null,
    dueDate: null,
    archivedAt: options.archivedTask ? '2026-12-02T00:00:00.000Z' : null,
    effectiveArchived: Boolean(options.archivedTask || options.archivedWorkspace),
    version: 1,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  }
  const project: Project = {
    id: PROJECT_ID,
    workspaceId: WS,
    name: 'Dự án A',
    description: '',
    createdBy: ME,
    archivedAt: null,
    effectiveArchived: false,
    version: 1,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  }

  const stub = stubFetch(call => {
    const url = new URL(call.url, 'http://x')
    const base = `/api/workspaces/${WS}`
    if (url.pathname.endsWith('/activity')) return emptyActivityResponse()
    if (url.pathname.endsWith('/summary')) return emptySummaryResponse()
    if (url.pathname === '/api/auth/session') return jsonResponse(200, { data: session })
    if (call.method !== 'GET' && call.headers['X-CSRF-Token'] !== session.csrfToken) return apiErrorResponse(403, 'CSRF_INVALID')
    if (call.method !== 'GET' && state.failNext) {
      const failure = state.failNext
      state.failNext = undefined
      return failure
    }
    if (url.pathname === base) return jsonResponse(200, { data: workspace })
    if (url.pathname === `${base}/members`) {
      return jsonResponse(200, { data: [], meta: { page: 1, limit: 100, total: 0, totalPages: 0 } })
    }
    if (url.pathname === `${base}/projects/${PROJECT_ID}`) return jsonResponse(200, { data: project })
    if (url.pathname === `${base}/tasks/${TASK_ID}`) return jsonResponse(200, { data: task })
    // Trang chi tiết còn có mục tệp đính kèm; ở bộ test này nó luôn trống.
    if (url.pathname === `${base}/tasks/${TASK_ID}/attachments`) return jsonResponse(200, { data: [] })
    const list = `${base}/tasks/${TASK_ID}/comments`
    if (url.pathname === list && call.method === 'GET') {
      if (options.failList) return apiErrorResponse(500, 'INTERNAL_ERROR')
      const p = Number(url.searchParams.get('page') ?? '1')
      const total = options.total ?? state.comments.length
      return jsonResponse(200, {
        data: state.comments,
        meta: { page: p, limit: 20, total, totalPages: Math.ceil(total / 20) },
      })
    }
    if (url.pathname === list && call.method === 'POST') {
      const created = comment({ id: `77777777-7777-4777-8777-${String(state.comments.length + 10).padStart(12, '0')}`, body: (call.body as { body: string }).body })
      state.comments.push(created)
      return jsonResponse(201, { data: created })
    }
    const one = url.pathname.match(new RegExp(`^${list}/([^/]+)$`))
    if (one) {
      const target = state.comments.find(item => item.id === one[1])
      if (!target) return apiErrorResponse(404, 'NOT_FOUND')
      if (call.method === 'PATCH') {
        target.body = (call.body as { body: string }).body
        target.editedAt = '2026-12-03T00:00:00.000Z'
        return jsonResponse(200, { data: target })
      }
      if (call.method === 'DELETE') {
        state.comments = state.comments.filter(item => item.id !== target.id)
        return new Response(null, { status: 204 })
      }
    }
    return apiErrorResponse(404, 'NOT_FOUND')
  })
  return { state, ...stub }
}

const writes = (calls: FetchCall[]) => calls.filter(call => call.method !== 'GET')

async function open(role: WorkspaceRole, options: Options = {}) {
  const server = fakeServer(role, options)
  renderWithProviders(<App />, { entries: [`/workspaces/${WS}/tasks/${TASK_ID}`] })
  await screen.findByRole('heading', { name: /Bình luận/ })
  await waitFor(() => expect(screen.queryByText('Đang tải bình luận…')).not.toBeInTheDocument())
  return server
}

const list = () => screen.getByRole('list', { name: 'Danh sách bình luận' })

describe('bình luận trong trang chi tiết công việc', () => {
  it('hiện danh sách kèm tác giả, gọi API page=1&limit=20; nội dung HTML hiển thị như chữ thường', async () => {
    const { calls } = await open('member', { comments: [comment({ body: '<b>đậm</b> & "ok"' })] })
    expect(within(list()).getByText('<b>đậm</b> & "ok"')).toBeInTheDocument()
    expect(within(list()).getByText(ME.email)).toBeInTheDocument()
    expect(calls.find(call => call.url.includes('/comments'))!.url).toBe(`/api/workspaces/${WS}/tasks/${TASK_ID}/comments?page=1&limit=20`)
  })

  it('chưa có bình luận: hiện trạng thái trống', async () => {
    await open('member', { comments: [] })
    expect(screen.getByText('Chưa có bình luận nào.')).toBeInTheDocument()
  })

  it('lỗi tải danh sách: hiện nút Thử lại', async () => {
    fakeServer('member', { failList: true })
    renderWithProviders(<App />, { entries: [`/workspaces/${WS}/tasks/${TASK_ID}`] })
    expect(await screen.findByRole('button', { name: /Thử lại/ })).toBeInTheDocument()
  })

  it('gửi bình luận: body đã cắt khoảng trắng, có CSRF, ô nhập được xóa, bình luận mới hiện ra', async () => {
    const user = userEvent.setup()
    const { calls } = await open('member')
    await user.type(screen.getByLabelText('Viết bình luận'), '  Xin chào cả nhóm  ')
    await user.click(screen.getByRole('button', { name: 'Gửi bình luận' }))
    await waitFor(() => expect(writes(calls)).toHaveLength(1))
    const post = writes(calls)[0]!
    expect(post.url).toBe(`/api/workspaces/${WS}/tasks/${TASK_ID}/comments`)
    expect(post.headers['X-CSRF-Token']).toBe(session.csrfToken)
    expect(post.body).toEqual({ body: 'Xin chào cả nhóm' })
    expect(await within(list()).findByText('Xin chào cả nhóm')).toBeInTheDocument()
    expect(screen.getByLabelText('Viết bình luận')).toHaveValue('')
  })

  it('chặn nội dung rỗng và quá 2000 ký tự ngay ở form, không gọi API', async () => {
    const user = userEvent.setup()
    const { calls } = await open('member')
    await user.click(screen.getByRole('button', { name: 'Gửi bình luận' }))
    expect(await screen.findByText('Vui lòng nhập nội dung bình luận.')).toBeInTheDocument()
    const box = screen.getByLabelText('Viết bình luận')
    await user.click(box)
    await user.paste('a'.repeat(2001))
    await user.click(screen.getByRole('button', { name: 'Gửi bình luận' }))
    expect(await screen.findByText('Bình luận tối đa 2.000 ký tự.')).toBeInTheDocument()
    expect(writes(calls)).toHaveLength(0)
  })

  it('lỗi khi gửi: giữ nguyên chữ đã gõ và báo lỗi', async () => {
    const user = userEvent.setup()
    const server = await open('member')
    server.state.failNext = apiErrorResponse(409, 'TASK_ARCHIVED')
    await user.type(screen.getByLabelText('Viết bình luận'), 'Giữ lại nhé')
    await user.click(screen.getByRole('button', { name: 'Gửi bình luận' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('đã được lưu trữ')
    expect(screen.getByLabelText('Viết bình luận')).toHaveValue('Giữ lại nhé')
  })

  it('viewer chỉ đọc: không có form, không có nút Sửa/Xóa', async () => {
    await open('viewer')
    expect(screen.queryByLabelText('Viết bình luận')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Sửa' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Xóa' })).not.toBeInTheDocument()
    expect(screen.getByText(/chỉ đọc được bình luận/)).toBeInTheDocument()
  })

  it('công việc hoặc nhóm đã lưu trữ: không có form và có lời giải thích', async () => {
    await open('owner', { archivedTask: true })
    expect(screen.queryByLabelText('Viết bình luận')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Sửa' })).not.toBeInTheDocument()
    expect(screen.getByText(/Không thể bình luận vì/)).toBeInTheDocument()
  })

  it('tác giả sửa bình luận của mình: PATCH đúng body, hiện nhãn "đã sửa"', async () => {
    const user = userEvent.setup()
    const { calls } = await open('member')
    await user.click(screen.getByRole('button', { name: 'Sửa' }))
    const box = screen.getByLabelText('Sửa bình luận')
    await user.clear(box)
    await user.type(box, 'Nội dung mới')
    await user.click(screen.getByRole('button', { name: 'Lưu bình luận' }))
    await waitFor(() => expect(writes(calls)).toHaveLength(1))
    expect(writes(calls)[0]!.method).toBe('PATCH')
    expect(writes(calls)[0]!.body).toEqual({ body: 'Nội dung mới' })
    expect(await within(list()).findByText(/đã sửa/)).toBeInTheDocument()
  })

  it('sửa rồi Hủy: không gọi API và trả lại nội dung cũ', async () => {
    const user = userEvent.setup()
    const { calls } = await open('member')
    await user.click(screen.getByRole('button', { name: 'Sửa' }))
    await user.type(screen.getByLabelText('Sửa bình luận'), ' thêm')
    await user.click(screen.getByRole('button', { name: 'Hủy' }))
    expect(within(list()).getByText('Bình luận của tôi')).toBeInTheDocument()
    expect(writes(calls)).toHaveLength(0)
  })

  it('không sửa được bình luận của người khác, kể cả owner; chỉ owner/admin mới có nút Xóa', async () => {
    await open('owner', { comments: [comment({ author: OTHER })] })
    expect(screen.queryByRole('button', { name: 'Sửa' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Xóa' })).toBeInTheDocument()
  })

  it('member không xóa được bình luận của người khác', async () => {
    await open('member', { comments: [comment({ author: OTHER })] })
    expect(screen.queryByRole('button', { name: 'Xóa' })).not.toBeInTheDocument()
  })

  it('xóa: hỏi xác nhận rồi gửi DELETE kèm CSRF; bình luận biến mất', async () => {
    const user = userEvent.setup()
    const { calls } = await open('member')
    await user.click(screen.getByRole('button', { name: 'Xóa' }))
    expect(writes(calls)).toHaveLength(0)
    await user.click(screen.getByRole('button', { name: 'Xác nhận xóa' }))
    await waitFor(() => expect(writes(calls)).toHaveLength(1))
    expect(writes(calls)[0]!.method).toBe('DELETE')
    expect(writes(calls)[0]!.headers['X-CSRF-Token']).toBe(session.csrfToken)
    await waitFor(() => expect(screen.getByText('Chưa có bình luận nào.')).toBeInTheDocument())
  })

  it('phân trang: hiện "Trang 1 / 2" và chuyển trang gửi page=2', async () => {
    const user = userEvent.setup()
    const { calls } = await open('member', { total: 25 })
    expect(screen.getByText('Trang 1 / 2')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Trang sau' }))
    await waitFor(() => expect(calls.at(-1)!.url).toContain('page=2'))
  })
})
