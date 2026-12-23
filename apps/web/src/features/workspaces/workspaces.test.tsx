import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import App from '@/app/App'
import { createAppQueryClient } from '@/app/queryClient'
import { resetPrivateState } from '@/features/auth/privateState'
import {
  apiErrorResponse,
  emptyActivityResponse,
  emptySummaryResponse,
  deferred,
  jsonResponse,
  renderWithProviders,
  session,
  stubFetch,
  type FetchCall,
} from '@/test/utils'
import { workspaceKeys, type Workspace, type WorkspaceRole } from './api'

let counter = 0
function ws(name: string, role: WorkspaceRole = 'owner', archived = false): Workspace {
  counter += 1
  const id = `00000000-0000-4000-8000-${String(counter).padStart(12, '0')}`
  return {
    id,
    name,
    role,
    archivedAt: archived ? '2026-12-02T00:00:00.000Z' : null,
    createdAt: `2026-12-01T00:00:${String(counter % 60).padStart(2, '0')}.000Z`,
    updatedAt: '2026-12-01T00:00:00.000Z',
  }
}

// Server giả có trạng thái, đủ để chạy các luồng workspace qua App thật. Kiểm CSRF và lọc/phân trang như server thật
// ở mức cần cho giao diện; nghiệp vụ và quyền thật đã có test riêng ở backend.
function fakeServer(initial: Workspace[], options: { pageSize?: number } = {}) {
  const state = { workspaces: [...initial] }
  const stub = stubFetch((call: FetchCall) => {
    const url = new URL(call.url, 'http://x')
    if (url.pathname.endsWith('/activity')) return emptyActivityResponse()
    if (url.pathname.endsWith('/summary')) return emptySummaryResponse()
    if (url.pathname === '/api/auth/session') return jsonResponse(200, { data: session })

    const isWrite = call.method !== 'GET'
    if (isWrite && call.headers['X-CSRF-Token'] !== session.csrfToken) return apiErrorResponse(403, 'CSRF_INVALID')

    if (url.pathname === '/api/workspaces' && call.method === 'GET') {
      const page = Number(url.searchParams.get('page') ?? '1')
      const limit = Number(url.searchParams.get('limit') ?? '20')
      const archive = url.searchParams.get('archive') ?? 'active'
      const q = (url.searchParams.get('q') ?? '').toLowerCase()
      const matched = state.workspaces
        .filter(w => (archive === 'all' ? true : archive === 'archived' ? w.archivedAt : !w.archivedAt))
        .filter(w => w.name.toLowerCase().includes(q))
      const size = options.pageSize ?? limit
      return jsonResponse(200, {
        data: matched.slice((page - 1) * size, page * size),
        meta: { page, limit: size, total: matched.length, totalPages: Math.ceil(matched.length / size) },
      })
    }
    if (url.pathname === '/api/workspaces' && call.method === 'POST') {
      const created = ws((call.body as { name: string }).name)
      state.workspaces.unshift(created)
      return jsonResponse(201, { data: created })
    }

    if (/^\/api\/workspaces\/[^/]+\/(members|invitations|projects)$/.test(url.pathname)) return emptyMembersPage()

    const match = url.pathname.match(/^\/api\/workspaces\/([^/]+)(\/archive|\/restore)?$/)
    if (match) {
      const found = state.workspaces.find(w => w.id === match[1])
      if (!found) return apiErrorResponse(404, 'NOT_FOUND')
      if (call.method === 'GET') return jsonResponse(200, { data: found })
      if (match[2] === '/archive') found.archivedAt = '2026-12-03T00:00:00.000Z'
      else if (match[2] === '/restore') found.archivedAt = null
      else found.name = (call.body as { name: string }).name
      return jsonResponse(200, { data: found })
    }
    return apiErrorResponse(404, 'NOT_FOUND')
  })
  return { state, ...stub }
}

// Trang chi tiết nhóm cũng tải danh sách thành viên và lời mời; các test ở file này không kiểm phần đó nên trả danh sách rỗng.
const emptyMembersPage = () => jsonResponse(200, { data: [], meta: { page: 1, limit: 10, total: 0, totalPages: 0 } })

const writes = (calls: FetchCall[]) => calls.filter(c => c.method !== 'GET')
const listCalls = (calls: FetchCall[]) => calls.filter(c => c.method === 'GET' && c.url.startsWith('/api/workspaces?'))

describe('danh sách nhóm', () => {
  it('hiện tên, vai trò và nhãn lưu trữ; gọi API với mặc định page=1, limit=10, archive=active', async () => {
    const { calls } = fakeServer([ws('Nhóm A', 'owner'), ws('Nhóm B', 'viewer'), ws('Nhóm C', 'admin', true)])
    renderWithProviders(<App />, { entries: ['/workspaces?archive=all'] })

    const list = await screen.findByRole('list')
    const items = within(list).getAllByRole('listitem')
    expect(items).toHaveLength(3)
    expect(within(items[0]!).getByText('Nhóm A')).toBeInTheDocument()
    expect(within(items[0]!).getByText('Chủ sở hữu')).toBeInTheDocument()
    expect(within(items[1]!).getByText('Người xem')).toBeInTheDocument()
    expect(within(items[2]!).getByText('Đã lưu trữ')).toBeInTheDocument()
    expect(within(items[2]!).getByText('Quản trị viên')).toBeInTheDocument()
    expect(listCalls(calls)[0]!.url).toBe('/api/workspaces?page=1&limit=10&archive=all')
  })

  it('trong lúc tải hiện trạng thái đang tải; tiêu đề trang luôn hiện', async () => {
    const gate = deferred<Response>()
    stubFetch(call => (call.url === '/api/auth/session' ? jsonResponse(200, { data: session }) : gate.promise))
    renderWithProviders(<App />, { entries: ['/workspaces'] })

    expect(await screen.findByText('Đang tải danh sách nhóm…')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Workspace của tôi' })).toBeInTheDocument()
  })

  it('chưa có nhóm nào: hiện trạng thái rỗng hướng dẫn tạo nhóm', async () => {
    fakeServer([])
    renderWithProviders(<App />, { entries: ['/workspaces'] })

    expect(await screen.findByText('Bạn chưa có nhóm nào')).toBeInTheDocument()
  })

  it('lỗi server: hiện lỗi, bấm Thử lại thì tải lại và hiện dữ liệu', async () => {
    let healthy = false
    const { calls } = stubFetch(call => {
      if (call.url === '/api/auth/session') return jsonResponse(200, { data: session })
      if (!healthy) return apiErrorResponse(500, 'INTERNAL_ERROR')
      return jsonResponse(200, { data: [ws('Nhóm sau lỗi')], meta: { page: 1, limit: 10, total: 1, totalPages: 1 } })
    })
    const user = userEvent.setup()
    renderWithProviders(<App />, { entries: ['/workspaces'] })

    expect(await screen.findByText('Không tải được danh sách nhóm')).toBeInTheDocument()
    // Không lộ message thô của server.
    expect(screen.queryByText('thông báo của server')).not.toBeInTheDocument()
    expect(listCalls(calls)).toHaveLength(1) // 5xx không tự thử lại

    healthy = true
    await user.click(screen.getByRole('button', { name: 'Thử lại' }))
    expect(await screen.findByText('Nhóm sau lỗi')).toBeInTheDocument()
  })

  it('tìm theo tên gửi q lên server; không có kết quả thì hiện trạng thái lọc và Xóa bộ lọc khôi phục', async () => {
    const { calls } = fakeServer([ws('Kế hoạch'), ws('Marketing')])
    const user = userEvent.setup()
    renderWithProviders(<App />, { entries: ['/workspaces'] })
    await screen.findByText('Kế hoạch')

    await user.type(screen.getByLabelText('Tìm theo tên'), '  mark  ')
    await user.click(screen.getByRole('button', { name: 'Tìm' }))
    await waitFor(() => expect(screen.queryByText('Kế hoạch')).not.toBeInTheDocument())
    expect(screen.getByText('Marketing')).toBeInTheDocument()
    expect(listCalls(calls).at(-1)!.url).toContain('q=mark')

    await user.clear(screen.getByLabelText('Tìm theo tên'))
    await user.type(screen.getByLabelText('Tìm theo tên'), 'không có')
    await user.click(screen.getByRole('button', { name: 'Tìm' }))
    expect(await screen.findByText('Không có nhóm phù hợp')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Xóa bộ lọc' }))
    expect(await screen.findByText('Kế hoạch')).toBeInTheDocument()
    expect(screen.getByLabelText('Tìm theo tên')).toHaveValue('')
  })

  it('đổi bộ lọc hiển thị gọi lại API với archive tương ứng', async () => {
    const { calls } = fakeServer([ws('Đang chạy'), ws('Đã cất', 'owner', true)])
    const user = userEvent.setup()
    renderWithProviders(<App />, { entries: ['/workspaces'] })
    await screen.findByText('Đang chạy')

    await user.selectOptions(screen.getByLabelText('Hiển thị'), 'archived')

    expect(await screen.findByText('Đã cất')).toBeInTheDocument()
    expect(screen.queryByText('Đang chạy')).not.toBeInTheDocument()
    expect(listCalls(calls).at(-1)!.url).toContain('archive=archived')
  })

  it('phân trang: Trang sau gọi page=2, nút bị khóa ở trang đầu và trang cuối', async () => {
    const { calls } = fakeServer([ws('N1'), ws('N2'), ws('N3')], { pageSize: 2 })
    const user = userEvent.setup()
    renderWithProviders(<App />, { entries: ['/workspaces'] })
    await screen.findByText('N1')

    expect(screen.getByText('Trang 1 / 2 (3 nhóm)')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Trang trước' })).toBeDisabled()

    await user.click(screen.getByRole('button', { name: 'Trang sau' }))

    expect(await screen.findByText('N3')).toBeInTheDocument()
    expect(listCalls(calls).at(-1)!.url).toContain('page=2')
    expect(screen.getByRole('button', { name: 'Trang sau' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Trang trước' })).toBeEnabled()
  })

  it('tham số URL sai (page, archive, q quá dài) rơi về mặc định thay vì gửi lên server', async () => {
    const { calls } = fakeServer([ws('Nhóm A')])
    renderWithProviders(<App />, { entries: [`/workspaces?page=abc&archive=zzz&q=${'x'.repeat(150)}`] })
    await screen.findByText('Không có nhóm phù hợp') // q dài bị cắt còn 100 ký tự nên không khớp tên nào

    const first = new URL(listCalls(calls)[0]!.url, 'http://x')
    expect(first.searchParams.get('page')).toBe('1')
    expect(first.searchParams.get('archive')).toBe('active')
    expect(first.searchParams.get('q')).toBe('x'.repeat(100))
  })

  it('trang vượt quá dữ liệu: gợi ý về trang đầu', async () => {
    fakeServer([ws('N1')])
    const user = userEvent.setup()
    renderWithProviders(<App />, { entries: ['/workspaces?page=9'] })

    expect(await screen.findByText('Trang này không có nhóm nào')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Về trang đầu' }))
    expect(await screen.findByText('N1')).toBeInTheDocument()
  })
})

describe('tạo nhóm', () => {
  it('tạo thành công: gửi tên đã trim kèm CSRF token rồi chuyển sang trang chi tiết nhóm mới', async () => {
    const { calls } = fakeServer([])
    const user = userEvent.setup()
    renderWithProviders(<App />, { entries: ['/workspaces'] })
    await screen.findByText('Bạn chưa có nhóm nào')

    await user.type(screen.getByLabelText('Tên nhóm'), '  Nhóm mới  ')
    await user.click(screen.getByRole('button', { name: 'Tạo nhóm' }))

    expect(await screen.findByRole('heading', { name: 'Nhóm mới', level: 1 })).toBeInTheDocument()
    const post = writes(calls)[0]!
    expect(post.method).toBe('POST')
    expect(post.url).toBe('/api/workspaces')
    expect(post.body).toEqual({ name: 'Nhóm mới' })
    expect(post.headers['X-CSRF-Token']).toBe(session.csrfToken)
    expect(post.headers['X-TeamBoard-Client']).toBe('web')
  })

  it('tên rỗng hoặc quá dài: báo lỗi ở ô nhập và KHÔNG gửi request', async () => {
    const { calls } = fakeServer([ws('Có sẵn')])
    const user = userEvent.setup()
    renderWithProviders(<App />, { entries: ['/workspaces'] })
    await screen.findByText('Có sẵn')

    await user.click(screen.getByRole('button', { name: 'Tạo nhóm' }))
    expect(await screen.findByText('Vui lòng nhập tên nhóm.')).toBeInTheDocument()

    await user.clear(screen.getByLabelText('Tên nhóm'))
    await user.click(screen.getByLabelText('Tên nhóm'))
    await user.paste('a'.repeat(101))
    await user.click(screen.getByRole('button', { name: 'Tạo nhóm' }))
    expect(await screen.findByText('Tên nhóm tối đa 100 ký tự.')).toBeInTheDocument()
    expect(writes(calls)).toHaveLength(0)
  })

  it('đúng 100 ký tự (emoji tính là 1) thì hợp lệ và được gửi đi: cùng quy tắc với backend', async () => {
    const { calls } = fakeServer([])
    const user = userEvent.setup()
    renderWithProviders(<App />, { entries: ['/workspaces'] })
    await screen.findByText('Bạn chưa có nhóm nào')

    // 100 emoji = 200 đơn vị UTF-16: nếu đếm bằng .length sẽ bị từ chối oan.
    await user.click(screen.getByRole('textbox', { name: 'Tên nhóm' }))
    await user.paste('😀'.repeat(100))
    await user.click(screen.getByRole('button', { name: 'Tạo nhóm' }))

    await waitFor(() => expect(writes(calls)).toHaveLength(1))
    expect(screen.queryByText('Tên nhóm tối đa 100 ký tự.')).not.toBeInTheDocument()
  })

  it('server báo lỗi field name: hiện dưới ô nhập và giữ nguyên nội dung đã gõ', async () => {
    stubFetch(call => {
      if (call.url === '/api/auth/session') return jsonResponse(200, { data: session })
      if (call.method === 'POST') {
        return apiErrorResponse(400, 'VALIDATION_ERROR', { fields: [{ path: 'name', message: 'Tên không hợp lệ theo server.' }] })
      }
      return jsonResponse(200, { data: [], meta: { page: 1, limit: 10, total: 0, totalPages: 0 } })
    })
    const user = userEvent.setup()
    renderWithProviders(<App />, { entries: ['/workspaces'] })
    await screen.findByText('Bạn chưa có nhóm nào')

    await user.type(screen.getByLabelText('Tên nhóm'), 'Nhóm lạ')
    await user.click(screen.getByRole('button', { name: 'Tạo nhóm' }))

    expect(await screen.findByText('Tên không hợp lệ theo server.')).toBeInTheDocument()
    expect(screen.getByLabelText('Tên nhóm')).toHaveValue('Nhóm lạ')
  })

  it('bấm nhanh nhiều lần chỉ gửi đúng một request', async () => {
    const gate = deferred<Response>()
    const { calls } = stubFetch(call => {
      if (call.url === '/api/auth/session') return jsonResponse(200, { data: session })
      if (call.method === 'POST') return gate.promise
      return jsonResponse(200, { data: [], meta: { page: 1, limit: 10, total: 0, totalPages: 0 } })
    })
    const user = userEvent.setup()
    renderWithProviders(<App />, { entries: ['/workspaces'] })
    await screen.findByText('Bạn chưa có nhóm nào')

    await user.type(screen.getByLabelText('Tên nhóm'), 'Một lần thôi{Enter}{Enter}{Enter}')

    await waitFor(() => expect(writes(calls)).toHaveLength(1))
    expect(screen.getByRole('button', { name: 'Đang tạo…' })).toBeDisabled()
  })

  it('mất mạng: báo lỗi, giữ nội dung đã gõ và nút dùng lại được', async () => {
    stubFetch(call => {
      if (call.url === '/api/auth/session') return jsonResponse(200, { data: session })
      if (call.method === 'POST') throw new TypeError('Failed to fetch')
      return jsonResponse(200, { data: [], meta: { page: 1, limit: 10, total: 0, totalPages: 0 } })
    })
    const user = userEvent.setup()
    renderWithProviders(<App />, { entries: ['/workspaces'] })
    await screen.findByText('Bạn chưa có nhóm nào')

    await user.type(screen.getByLabelText('Tên nhóm'), 'Nhóm offline')
    await user.click(screen.getByRole('button', { name: 'Tạo nhóm' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Không kết nối được máy chủ')
    expect(screen.getByLabelText('Tên nhóm')).toHaveValue('Nhóm offline')
    expect(screen.getByRole('button', { name: 'Tạo nhóm' })).toBeEnabled()
  })
})

describe('chi tiết nhóm: hiển thị theo vai trò', () => {
  it('owner thấy đổi tên và lưu trữ', async () => {
    const target = ws('Của tôi', 'owner')
    fakeServer([target])
    renderWithProviders(<App />, { entries: [`/workspaces/${target.id}`] })

    expect(await screen.findByRole('heading', { name: 'Của tôi', level: 1 })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Đổi tên nhóm' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Lưu trữ nhóm' })).toBeInTheDocument()
  })

  it('admin chỉ thấy đổi tên, không thấy lưu trữ', async () => {
    const target = ws('Của admin', 'admin')
    fakeServer([target])
    renderWithProviders(<App />, { entries: [`/workspaces/${target.id}`] })

    await screen.findByRole('heading', { name: 'Đổi tên nhóm' })
    expect(screen.queryByRole('button', { name: 'Lưu trữ nhóm' })).not.toBeInTheDocument()
  })

  it.each(['member', 'viewer'] as const)('%s chỉ xem: không có form hay nút thay đổi', async role => {
    const target = ws('Chỉ xem', role)
    fakeServer([target])
    renderWithProviders(<App />, { entries: [`/workspaces/${target.id}`] })

    expect(await screen.findByText(/chỉ xem được thông tin nhóm/)).toBeInTheDocument()
    expect(screen.queryByLabelText('Tên nhóm')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /lưu trữ|khôi phục/i })).not.toBeInTheDocument()
  })

  it('nhóm đã lưu trữ: có thông báo, không đổi tên được; owner thấy Khôi phục, admin thì không', async () => {
    const asOwner = ws('Cũ của owner', 'owner', true)
    const asAdmin = ws('Cũ của admin', 'admin', true)
    fakeServer([asOwner, asAdmin])

    const first = renderWithProviders(<App />, { entries: [`/workspaces/${asOwner.id}`] })
    expect(await screen.findByText(/đã được lưu trữ nên không thể chỉnh sửa/)).toBeInTheDocument()
    expect(screen.queryByLabelText('Tên nhóm')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Khôi phục nhóm' })).toBeInTheDocument()
    first.unmount()

    renderWithProviders(<App />, { entries: [`/workspaces/${asAdmin.id}`] })
    await screen.findByText(/đã được lưu trữ nên không thể chỉnh sửa/)
    expect(screen.queryByRole('button', { name: 'Khôi phục nhóm' })).not.toBeInTheDocument()
  })

  it('nhóm không tồn tại hoặc ngoài quyền: cùng một thông báo "Không tìm thấy nhóm"', async () => {
    fakeServer([])
    renderWithProviders(<App />, { entries: ['/workspaces/00000000-0000-4000-8000-0000000000ff'] })

    expect(await screen.findByText('Không tìm thấy nhóm')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Về danh sách nhóm' })).toHaveAttribute('href', '/workspaces')
  })
})

describe('chi tiết nhóm: thao tác', () => {
  it('đổi tên: gửi PATCH với CSRF, tiêu đề cập nhật theo tên server trả về', async () => {
    const target = ws('Tên cũ', 'owner')
    const { calls } = fakeServer([target])
    const user = userEvent.setup()
    renderWithProviders(<App />, { entries: [`/workspaces/${target.id}`] })
    await screen.findByRole('heading', { name: 'Tên cũ', level: 1 })

    await user.clear(screen.getByLabelText('Tên nhóm'))
    await user.type(screen.getByLabelText('Tên nhóm'), '  Tên mới ')
    await user.click(screen.getByRole('button', { name: 'Lưu tên mới' }))

    expect(await screen.findByRole('heading', { name: 'Tên mới', level: 1 })).toBeInTheDocument()
    const patch = writes(calls)[0]!
    expect(patch.method).toBe('PATCH')
    expect(patch.url).toBe(`/api/workspaces/${target.id}`)
    expect(patch.body).toEqual({ name: 'Tên mới' })
    expect(patch.headers['X-CSRF-Token']).toBe(session.csrfToken)
  })

  it('bị 403 khi đổi tên (quyền vừa đổi): báo lỗi, tải lại chi tiết và form biến mất theo vai trò mới', async () => {
    const target = ws('Nhóm', 'admin')
    let serverRole: WorkspaceRole = 'admin'
    stubFetch(call => {
      if (call.url === '/api/auth/session') return jsonResponse(200, { data: session })
      if (/\/summary(\?|$)/.test(call.url)) return emptySummaryResponse()
      if (/\/(members|invitations|projects|activity)(\?|$)/.test(call.url)) return emptyMembersPage()
      if (call.method === 'PATCH') {
        serverRole = 'viewer'
        return apiErrorResponse(403, 'FORBIDDEN')
      }
      return jsonResponse(200, { data: { ...target, role: serverRole } })
    })
    const user = userEvent.setup()
    renderWithProviders(<App />, { entries: [`/workspaces/${target.id}`] })
    await screen.findByLabelText('Tên nhóm')

    await user.type(screen.getByLabelText('Tên nhóm'), ' mới')
    await user.click(screen.getByRole('button', { name: 'Lưu tên mới' }))

    await waitFor(() => expect(screen.queryByLabelText('Tên nhóm')).not.toBeInTheDocument())
    expect(screen.getByText(/chỉ xem được thông tin nhóm/)).toBeInTheDocument()
  })

  it('lưu trữ cần xác nhận: Hủy thì không gửi gì; Xác nhận thì gửi và nhóm chuyển sang lưu trữ', async () => {
    const target = ws('Sắp cất', 'owner')
    const { calls } = fakeServer([target])
    const user = userEvent.setup()
    renderWithProviders(<App />, { entries: [`/workspaces/${target.id}`] })
    await screen.findByRole('button', { name: 'Lưu trữ nhóm' })

    await user.click(screen.getByRole('button', { name: 'Lưu trữ nhóm' }))
    expect(screen.getByText('Lưu trữ nhóm “Sắp cất”?')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Hủy' }))
    expect(writes(calls)).toHaveLength(0)

    await user.click(screen.getByRole('button', { name: 'Lưu trữ nhóm' }))
    await user.click(screen.getByRole('button', { name: 'Xác nhận lưu trữ' }))

    expect(await screen.findByText(/đã được lưu trữ nên không thể chỉnh sửa/)).toBeInTheDocument()
    const post = writes(calls)[0]!
    expect(post.url).toBe(`/api/workspaces/${target.id}/archive`)
    expect(post.body).toEqual({})
    expect(screen.getByRole('button', { name: 'Khôi phục nhóm' })).toBeInTheDocument()
  })

  it('khôi phục: gửi restore và quay lại trạng thái hoạt động', async () => {
    const target = ws('Đã cất', 'owner', true)
    const { calls } = fakeServer([target])
    const user = userEvent.setup()
    renderWithProviders(<App />, { entries: [`/workspaces/${target.id}`] })

    await user.click(await screen.findByRole('button', { name: 'Khôi phục nhóm' }))

    expect(await screen.findByRole('button', { name: 'Lưu trữ nhóm' })).toBeInTheDocument()
    expect(writes(calls)[0]!.url).toBe(`/api/workspaces/${target.id}/restore`)
    expect(screen.queryByText(/đã được lưu trữ nên không thể chỉnh sửa/)).not.toBeInTheDocument()
  })

  it('người khác vừa lưu trữ nhóm (ALREADY_ARCHIVED): báo rõ và giao diện khớp lại với server', async () => {
    const target = ws('Đua nhau', 'owner')
    let archivedOnServer = false
    stubFetch(call => {
      if (call.url === '/api/auth/session') return jsonResponse(200, { data: session })
      if (/\/summary(\?|$)/.test(call.url)) return emptySummaryResponse()
      if (/\/(members|invitations|projects|activity)(\?|$)/.test(call.url)) return emptyMembersPage()
      if (call.method === 'POST') {
        archivedOnServer = true
        return apiErrorResponse(409, 'ALREADY_ARCHIVED')
      }
      return jsonResponse(200, { data: { ...target, archivedAt: archivedOnServer ? '2026-12-03T00:00:00.000Z' : null } })
    })
    const user = userEvent.setup()
    renderWithProviders(<App />, { entries: [`/workspaces/${target.id}`] })

    await user.click(await screen.findByRole('button', { name: 'Lưu trữ nhóm' }))
    await user.click(screen.getByRole('button', { name: 'Xác nhận lưu trữ' }))

    // Sau khi tải lại, nhóm hiện đã lưu trữ và phần "Lưu trữ nhóm" biến mất.
    expect(await screen.findByText(/đã được lưu trữ nên không thể chỉnh sửa/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Lưu trữ nhóm' })).not.toBeInTheDocument()
  })
})

describe('dữ liệu riêng tư trong cache', () => {
  it('đăng xuất xóa danh sách và chi tiết nhóm khỏi cache, nhưng giữ trạng thái phiên', () => {
    const queryClient = createAppQueryClient()
    const params = { page: 1, q: '', archive: 'active' as const }
    queryClient.setQueryData(workspaceKeys.list(params), { data: [], meta: {} })
    queryClient.setQueryData(workspaceKeys.detail('x'), { id: 'x' })

    resetPrivateState(queryClient)

    expect(queryClient.getQueryData(workspaceKeys.list(params))).toBeUndefined()
    expect(queryClient.getQueryData(workspaceKeys.detail('x'))).toBeUndefined()
  })
})
