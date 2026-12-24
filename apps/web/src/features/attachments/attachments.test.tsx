import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import App from '@/app/App'
import { emptyActivityResponse, emptySummaryResponse, apiErrorResponse, jsonResponse, renderWithProviders, session, stubFetch, type FetchCall } from '@/test/utils'
import type { Project } from '../projects/api'
import type { Task } from '../tasks/api'
import type { Workspace, WorkspaceRole } from '../workspaces/api'
import type { TaskAttachment } from './api'

const WS = '00000000-0000-4000-8000-000000000001'
const PROJECT_ID = '44444444-4444-4444-8444-000000000001'
const TASK_ID = '55555555-5555-4555-8555-000000000001'
const ME = { id: session.user.id, email: session.user.email }
const OTHER = { id: '66666666-6666-4666-8666-000000000002', email: 'binh@example.test' }

function attachment(over: Partial<TaskAttachment> = {}): TaskAttachment {
  return {
    id: '88888888-8888-4888-8888-000000000001',
    taskId: TASK_ID,
    uploader: ME,
    fileName: 'bao-cao.pdf',
    contentType: 'application/pdf',
    sizeBytes: 2048,
    createdAt: '2026-12-01T08:00:00.000Z',
    ...over,
  }
}

type Options = { archivedTask?: boolean; items?: TaskAttachment[]; failList?: boolean }

// Server giả có trạng thái cho tệp đính kèm qua App thật. Quyền và kiểm tra nội dung thật đã có test backend;
// ở đây kiểm giao diện gửi đúng request (body nhị phân, Content-Type, tên tệp mã hóa, CSRF), chặn sớm tệp xấu,
// ẩn/hiện nút theo vai trò và xử lý lỗi.
function fakeServer(myRole: WorkspaceRole, options: Options = {}) {
  const state = { items: options.items ?? [attachment()], failNext: undefined as undefined | Response }
  const workspace: Workspace = {
    id: WS,
    name: 'Nhóm Test',
    role: myRole,
    archivedAt: null,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  }
  const task: Task = {
    id: TASK_ID,
    workspaceId: WS,
    projectId: PROJECT_ID,
    projectName: 'Dự án A',
    title: 'Việc có tệp',
    description: '',
    status: 'todo',
    createdBy: ME,
    assignee: null,
    dueDate: null,
    archivedAt: options.archivedTask ? '2026-12-02T00:00:00.000Z' : null,
    effectiveArchived: Boolean(options.archivedTask),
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
    if (url.pathname === `${base}/members`) return jsonResponse(200, { data: [], meta: { page: 1, limit: 100, total: 0, totalPages: 0 } })
    if (url.pathname === `${base}/projects/${PROJECT_ID}`) return jsonResponse(200, { data: project })
    if (url.pathname === `${base}/tasks/${TASK_ID}`) return jsonResponse(200, { data: task })
    if (url.pathname === `${base}/tasks/${TASK_ID}/comments`) {
      return jsonResponse(200, { data: [], meta: { page: 1, limit: 20, total: 0, totalPages: 0 } })
    }
    const list = `${base}/tasks/${TASK_ID}/attachments`
    if (url.pathname === list && call.method === 'GET') {
      if (options.failList) return apiErrorResponse(500, 'INTERNAL_ERROR')
      return jsonResponse(200, { data: state.items })
    }
    if (url.pathname === list && call.method === 'POST') {
      const file = call.raw as Blob
      const created = attachment({
        id: `88888888-8888-4888-8888-${String(state.items.length + 10).padStart(12, '0')}`,
        fileName: decodeURIComponent(call.headers['X-File-Name'] ?? ''),
        contentType: call.headers['Content-Type'] as TaskAttachment['contentType'],
        sizeBytes: file.size,
      })
      state.items.push(created)
      return jsonResponse(201, { data: created })
    }
    const one = url.pathname.match(new RegExp(`^${list}/([^/]+)$`))
    if (one && call.method === 'DELETE') {
      if (!state.items.some(item => item.id === one[1])) return apiErrorResponse(404, 'NOT_FOUND')
      state.items = state.items.filter(item => item.id !== one[1])
      return new Response(null, { status: 204 })
    }
    return apiErrorResponse(404, 'NOT_FOUND')
  })
  return { state, ...stub }
}

const writes = (calls: FetchCall[]) => calls.filter(call => call.method !== 'GET')

async function open(role: WorkspaceRole, options: Options = {}) {
  const server = fakeServer(role, options)
  renderWithProviders(<App />, { entries: [`/workspaces/${WS}/tasks/${TASK_ID}`] })
  await screen.findByRole('heading', { name: /Tệp đính kèm/ })
  await waitFor(() => expect(screen.queryByText('Đang tải tệp đính kèm…')).not.toBeInTheDocument())
  return server
}

const list = () => screen.getByRole('list', { name: 'Danh sách tệp đính kèm' })
const fileInput = () => screen.getByLabelText('Thêm tệp đính kèm') as HTMLInputElement
// applyAccept: false vì giả lập người dùng chọn tệp ngoài danh sách (trình duyệt cho đổi bộ lọc "mọi tệp").
const pick = (user: ReturnType<typeof userEvent.setup>, file: File) =>
  userEvent.setup({ applyAccept: false }).upload(fileInput(), file).then(() => user)

describe('tệp đính kèm trong trang chi tiết công việc', () => {
  it('hiện danh sách kèm kích thước, người tải, liên kết tải về đúng đường dẫn', async () => {
    await open('member', { items: [attachment({ fileName: 'Báo cáo tháng.pdf', sizeBytes: 1536 })] })
    const link = within(list()).getByRole('link', { name: 'Báo cáo tháng.pdf' })
    expect(link).toHaveAttribute('href', `/api/workspaces/${WS}/tasks/${TASK_ID}/attachments/88888888-8888-4888-8888-000000000001/download`)
    expect(link).toHaveAttribute('download', 'Báo cáo tháng.pdf')
    expect(within(list()).getByText(/1\.5 KB/)).toBeInTheDocument()
    expect(within(list()).getByText(new RegExp(ME.email))).toBeInTheDocument()
  })

  it('tên tệp có HTML hiển thị như chữ thường', async () => {
    await open('member', { items: [attachment({ fileName: '<img src=x onerror=alert(1)>.png' })] })
    expect(within(list()).getByText('<img src=x onerror=alert(1)>.png')).toBeInTheDocument()
    expect(list().querySelector('img')).toBeNull()
  })

  it('chưa có tệp: trạng thái trống; lỗi tải: có nút thử lại', async () => {
    await open('member', { items: [] })
    expect(screen.getByText('Chưa có tệp đính kèm nào.')).toBeInTheDocument()
  })

  it('lỗi tải danh sách: hiện thông báo chung', async () => {
    fakeServer('member', { failList: true })
    renderWithProviders(<App />, { entries: [`/workspaces/${WS}/tasks/${TASK_ID}`] })
    expect(await screen.findByText('Không tải được tệp đính kèm', undefined, { timeout: 5000 })).toBeInTheDocument()
  })

  it('tải tệp hợp lệ: gửi body nhị phân với Content-Type của tệp, tên mã hóa, CSRF; danh sách có thêm tệp', async () => {
    const user = userEvent.setup()
    const { calls } = await open('member', { items: [] })
    const file = new File(['%PDF-1.4 xin chào'], 'Hợp đồng số 1.pdf', { type: 'application/pdf' })
    await pick(user, file)
    await waitFor(() => expect(writes(calls)).toHaveLength(1))
    const call = writes(calls)[0]!
    expect(call.method).toBe('POST')
    expect(call.url).toBe(`/api/workspaces/${WS}/tasks/${TASK_ID}/attachments`)
    expect(call.headers['Content-Type']).toBe('application/pdf')
    expect(call.headers['X-File-Name']).toBe(encodeURIComponent('Hợp đồng số 1.pdf'))
    expect(call.headers['X-TeamBoard-Client']).toBe('web')
    expect(call.headers['X-CSRF-Token']).toBe(session.csrfToken)
    expect(call.raw).toBe(file)
    expect(await within(list()).findByRole('link', { name: 'Hợp đồng số 1.pdf' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /Tệp đính kèm \(1\)/ })).toBeInTheDocument()
  })

  it.each([
    ['loại không cho phép', new File(['<svg/>'], 'a.svg', { type: 'image/svg+xml' }), /Chỉ đính kèm được/],
    ['không rõ loại', new File(['abc'], 'a.bin', { type: '' }), /Chỉ đính kèm được/],
    ['đuôi không khớp loại', new File(['x'], 'chay.bat', { type: 'text/plain' }), /không khớp loại tệp/],
    ['tệp rỗng', new File([], 'rong.png', { type: 'image/png' }), /rỗng/],
    ['quá 5 MB', new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'lon.png', { type: 'image/png' }), /lớn hơn 5 MB/],
  ])('chặn ngay ở trình duyệt: %s, không gọi API', async (_label, file, message) => {
    const user = userEvent.setup()
    const { calls } = await open('member', { items: [] })
    await pick(user, file)
    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    expect(writes(calls)).toHaveLength(0)
  })

  it('đúng 5 MB thì vẫn được gửi', async () => {
    const user = userEvent.setup()
    const { calls } = await open('member', { items: [] })
    await pick(user, new File([new Uint8Array(5 * 1024 * 1024)], 'vua.png', { type: 'image/png' }))
    await waitFor(() => expect(writes(calls)).toHaveLength(1))
  })

  it.each([
    ['ATTACHMENT_INVALID', 400, /Tệp không hợp lệ/],
    ['ATTACHMENT_TYPE_NOT_ALLOWED', 415, /Chỉ đính kèm được/],
    ['ATTACHMENT_LIMIT_REACHED', 409, /đã có 20 tệp/],
    ['BODY_TOO_LARGE', 413, /lớn hơn 5 MB/],
    ['TASK_ARCHIVED', 409, /đã được lưu trữ/],
    ['FORBIDDEN', 403, /không có quyền/],
    ['INTERNAL_ERROR', 500, /Máy chủ đang gặp sự cố/],
  ])('lỗi %s từ máy chủ: thông báo đúng, không lộ message thô', async (code, status, message) => {
    const user = userEvent.setup()
    const server = await open('member', { items: [] })
    server.state.failNext = apiErrorResponse(status, code)
    await pick(user, new File(['%PDF-1'], 'a.pdf', { type: 'application/pdf' }))
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(message)
    expect(alert).not.toHaveTextContent('thông báo của server')
  })

  it('đã đủ 20 tệp: ô chọn tệp bị khóa', async () => {
    const items = Array.from({ length: 20 }, (_v, i) =>
      attachment({ id: `88888888-8888-4888-8888-${String(i + 1).padStart(12, '0')}`, fileName: `f${i}.pdf` }),
    )
    await open('member', { items })
    expect(fileInput()).toBeDisabled()
  })

  it('viewer: xem được, không có ô tải lên lẫn nút xóa', async () => {
    await open('viewer')
    expect(within(list()).getByRole('link', { name: 'bao-cao.pdf' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Thêm tệp đính kèm')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Xóa / })).not.toBeInTheDocument()
    expect(screen.getByText(/chỉ xem và tải được tệp/)).toBeInTheDocument()
  })

  it('công việc đã lưu trữ: không tải lên, không xóa', async () => {
    await open('owner', { archivedTask: true })
    expect(screen.queryByLabelText('Thêm tệp đính kèm')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Xóa / })).not.toBeInTheDocument()
    expect(screen.getByText(/Không thể thay đổi tệp vì/)).toBeInTheDocument()
  })

  it('member chỉ thấy nút xóa ở tệp của mình', async () => {
    const mine = attachment({ id: '88888888-8888-4888-8888-000000000001', fileName: 'cua-toi.pdf' })
    const theirs = attachment({ id: '88888888-8888-4888-8888-000000000002', fileName: 'cua-ho.pdf', uploader: OTHER })
    await open('member', { items: [mine, theirs] })
    expect(screen.getByRole('button', { name: 'Xóa cua-toi.pdf' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Xóa cua-ho.pdf' })).not.toBeInTheDocument()
  })

  it('owner thấy nút xóa cho mọi tệp', async () => {
    const theirs = attachment({ fileName: 'cua-ho.pdf', uploader: OTHER })
    await open('owner', { items: [theirs] })
    expect(screen.getByRole('button', { name: 'Xóa cua-ho.pdf' })).toBeInTheDocument()
  })

  it('xóa: hỏi xác nhận, Hủy không gọi API, xác nhận gửi DELETE kèm CSRF rồi tệp biến mất', async () => {
    const user = userEvent.setup()
    const { calls } = await open('member')
    await user.click(screen.getByRole('button', { name: 'Xóa bao-cao.pdf' }))
    await user.click(screen.getByRole('button', { name: 'Hủy' }))
    expect(writes(calls)).toHaveLength(0)
    await user.click(screen.getByRole('button', { name: 'Xóa bao-cao.pdf' }))
    await user.click(screen.getByRole('button', { name: 'Xác nhận xóa bao-cao.pdf' }))
    await waitFor(() => expect(writes(calls)).toHaveLength(1))
    expect(writes(calls)[0]!.method).toBe('DELETE')
    expect(writes(calls)[0]!.headers['X-CSRF-Token']).toBe(session.csrfToken)
    expect(await screen.findByText('Chưa có tệp đính kèm nào.')).toBeInTheDocument()
  })

  it('xóa lỗi 404 (người khác đã xóa): báo và tải lại danh sách', async () => {
    const user = userEvent.setup()
    const server = await open('member')
    server.state.items = []
    await user.click(screen.getByRole('button', { name: 'Xóa bao-cao.pdf' }))
    await user.click(screen.getByRole('button', { name: 'Xác nhận xóa bao-cao.pdf' }))
    await waitFor(() => expect(screen.queryByRole('link', { name: 'bao-cao.pdf' })).not.toBeInTheDocument())
    expect(await screen.findByText('Chưa có tệp đính kèm nào.')).toBeInTheDocument()
  })
})
