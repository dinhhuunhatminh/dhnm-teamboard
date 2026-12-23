import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import App from '@/app/App'
import { emptyActivityResponse, emptySummaryResponse, apiErrorResponse, jsonResponse, renderWithProviders, session, stubFetch, type FetchCall } from '@/test/utils'
import type { Workspace, WorkspaceRole } from '../api'
import type { Member } from './api'

const WORKSPACE_ID = '00000000-0000-4000-8000-000000000001'
const ME = session.user.id

const uid = (n: number) => `22222222-2222-4222-8222-${String(n).padStart(12, '0')}`

function member(id: string, email: string, role: WorkspaceRole): Member {
  return { workspaceId: WORKSPACE_ID, user: { id, email }, role, joinedAt: '2026-12-01T00:00:00.000Z' }
}

// Danh sách chuẩn: mình ('an') ở vai trò do test chọn, kèm một người ở mỗi vai trò khác (id cố định để test tham chiếu).
// Owner là chính mình thì không có thêm owner nào khác: mỗi nhóm luôn có đúng một owner.
const OTHERS: Array<[number, string, WorkspaceRole]> = [
  [10, 'chu', 'owner'],
  [11, 'quan', 'admin'],
  [12, 'binh', 'member'],
  [13, 'cuong', 'viewer'],
]

function team(myRole: WorkspaceRole): Member[] {
  const list = OTHERS.filter(([, , role]) => !(myRole === 'owner' && role === 'owner')).map(([n, name, role]) =>
    member(uid(n), `${name}@example.com`, role),
  )
  list.push(member(ME, 'an@example.com', myRole))
  return list
}

type Options = { archived?: boolean; failMembers?: boolean }

// Server giả có trạng thái cho các luồng thành viên qua App thật. Quy tắc quyền thật đã có test backend riêng;
// ở đây chỉ kiểm giao diện gửi đúng request và cập nhật đúng theo phản hồi.
function fakeServer(myRole: WorkspaceRole, options: Options = {}) {
  const state = {
    members: team(myRole),
    workspace: {
      id: WORKSPACE_ID,
      name: 'Nhóm Test',
      role: myRole,
      archivedAt: options.archived ? '2026-12-02T00:00:00.000Z' : null,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    } as Workspace,
    onWrite: undefined as undefined | ((call: FetchCall) => Response | undefined),
    failNext: undefined as undefined | Response,
  }

  const stub = stubFetch(call => {
    const url = new URL(call.url, 'http://x')
    if (url.pathname.endsWith('/activity')) return emptyActivityResponse()
    if (url.pathname.endsWith('/summary')) return emptySummaryResponse()
    if (url.pathname === '/api/auth/session') return jsonResponse(200, { data: session })
    if (call.method !== 'GET' && call.headers['X-CSRF-Token'] !== session.csrfToken) return apiErrorResponse(403, 'CSRF_INVALID')

    if (url.pathname === '/api/workspaces' && call.method === 'GET') {
      return jsonResponse(200, { data: [], meta: { page: 1, limit: 10, total: 0, totalPages: 0 } })
    }
    if (url.pathname === `/api/workspaces/${WORKSPACE_ID}` && call.method === 'GET') {
      return jsonResponse(200, { data: state.workspace })
    }

    // Mục Lời mời (owner/admin) cũng được dựng cùng trang; các test ở file này không kiểm phần đó nên trả danh sách rỗng.
    if (`${url.pathname}`.match(/\/(invitations|projects)$/) && call.method === 'GET') {
      return jsonResponse(200, { data: [], meta: { page: 1, limit: 10, total: 0, totalPages: 0 } })
    }

    if (url.pathname === `/api/workspaces/${WORKSPACE_ID}/members` && call.method === 'GET') {
      if (options.failMembers) return apiErrorResponse(500, 'INTERNAL_ERROR')
      const role = url.searchParams.get('role')
      const page = Number(url.searchParams.get('page') ?? '1')
      const limit = Number(url.searchParams.get('limit') ?? '10')
      const matched = state.members.filter(item => !role || item.role === role)
      return jsonResponse(200, {
        data: matched.slice((page - 1) * limit, page * limit),
        meta: { page, limit, total: matched.length, totalPages: Math.ceil(matched.length / limit) },
      })
    }

    if (call.method !== 'GET' && state.failNext) {
      const failure = state.failNext
      state.failNext = undefined
      return failure
    }
    const override = state.onWrite?.(call)
    if (override) return override

    const roleMatch = url.pathname.match(/\/members\/([^/]+)\/role$/)
    if (roleMatch && call.method === 'PATCH') {
      const target = state.members.find(item => item.user.id === roleMatch[1])
      if (!target) return apiErrorResponse(404, 'NOT_FOUND')
      target.role = (call.body as { role: WorkspaceRole }).role
      return jsonResponse(200, { data: target })
    }
    const removeMatch = url.pathname.match(/\/members\/([^/]+)$/)
    if (removeMatch && call.method === 'DELETE') {
      state.members = state.members.filter(item => item.user.id !== removeMatch[1])
      return jsonResponse(204)
    }
    if (url.pathname.endsWith('/leave') && call.method === 'POST') {
      state.members = state.members.filter(item => item.user.id !== ME)
      return jsonResponse(204)
    }
    if (url.pathname.endsWith('/transfer-owner') && call.method === 'POST') {
      const targetId = (call.body as { userId: string }).userId
      for (const item of state.members) {
        if (item.role === 'owner') item.role = 'admin'
        if (item.user.id === targetId) item.role = 'owner'
      }
      state.workspace = { ...state.workspace, role: 'admin' }
      const owner = state.members.find(item => item.user.id === targetId)!
      return jsonResponse(200, { data: { workspace: state.workspace, owner } })
    }
    return apiErrorResponse(404, 'NOT_FOUND')
  })
  return { state, ...stub }
}

const writes = (calls: FetchCall[]) => calls.filter(call => call.method !== 'GET')

async function openTeam(myRole: WorkspaceRole, options: Options = {}) {
  const server = fakeServer(myRole, options)
  renderWithProviders(<App />, { entries: [`/workspaces/${WORKSPACE_ID}`] })
  await screen.findByRole('list', { name: 'Danh sách thành viên' })
  return server
}

// Chỉ tìm trong danh sách thành viên: email của chính mình còn hiện cả ở thanh đầu trang.
const row = (email: string) =>
  within(screen.getByRole('list', { name: 'Danh sách thành viên' })).getByText(email).closest('li') as HTMLElement

describe('danh sách thành viên', () => {
  it('hiện email, vai trò, đánh dấu chính mình; gọi API với page=1, limit=10', async () => {
    const { calls } = await openTeam('member')

    expect(within(row('an@example.com')).getByText('(bạn)')).toBeInTheDocument()
    expect(within(row('chu@example.com')).getByText('Chủ sở hữu')).toBeInTheDocument()
    expect(within(row('quan@example.com')).getByText('Quản trị viên')).toBeInTheDocument()
    expect(within(row('cuong@example.com')).getByText('Người xem')).toBeInTheDocument()
    const call = calls.find(item => item.url.includes('/members'))!
    expect(call.url).toBe(`/api/workspaces/${WORKSPACE_ID}/members?page=1&limit=10`)
  })

  it('lọc theo vai trò gửi tham số role và chỉ hiện đúng nhóm đó', async () => {
    const user = userEvent.setup()
    const { calls } = await openTeam('member')

    await user.selectOptions(screen.getByLabelText('Lọc theo vai trò'), 'admin')

    await waitFor(() => expect(screen.queryByText('binh@example.com')).not.toBeInTheDocument())
    expect(screen.getByText('quan@example.com')).toBeInTheDocument()
    expect(calls.some(item => item.url.endsWith('role=admin'))).toBe(true)
  })

  it('lọc ra nhóm rỗng: hiện trạng thái rỗng, không phải lỗi', async () => {
    const user = userEvent.setup()
    const { state } = await openTeam('owner')
    state.members = state.members.filter(item => item.role !== 'viewer')

    await user.selectOptions(screen.getByLabelText('Lọc theo vai trò'), 'viewer')

    expect(await screen.findByText('Không có thành viên nào')).toBeInTheDocument()
  })

  it('nhiều hơn một trang: có phân trang và sang trang sau gửi page=2', async () => {
    const server = fakeServer('owner')
    for (let n = 0; n < 8; n += 1) server.state.members.push(member(uid(100 + n), `them${n}@example.com`, 'member'))
    renderWithProviders(<App />, { entries: [`/workspaces/${WORKSPACE_ID}`] })
    await screen.findByRole('list', { name: 'Danh sách thành viên' })
    const user = userEvent.setup()

    expect(screen.getByText('Trang 1 / 2')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Trang sau' }))

    expect(await screen.findByText('Trang 2 / 2')).toBeInTheDocument()
    expect(server.calls.some(item => item.url.includes('page=2'))).toBe(true)
  })

  it('lỗi tải hiện thông báo kèm nút thử lại, không hiện chữ thô của server', async () => {
    fakeServer('owner', { failMembers: true })
    renderWithProviders(<App />, { entries: [`/workspaces/${WORKSPACE_ID}`] })

    expect(await screen.findByText('Không tải được danh sách thành viên')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /thử lại/i })).toBeInTheDocument()
    expect(screen.queryByText('thông báo của server')).not.toBeInTheDocument()
  })
})

describe('điều khiển hiện theo vai trò của người xem', () => {
  it('owner: đổi vai trò, gỡ và chuyển quyền cho người khác; không có gì trên dòng owner/chính mình; không có Rời nhóm', async () => {
    await openTeam('owner')

    const binh = row('binh@example.com')
    expect(within(binh).getByLabelText('Vai trò của binh@example.com')).toBeInTheDocument()
    expect(within(binh).getByRole('button', { name: /Gỡ/ })).toBeInTheDocument()
    expect(within(binh).getByRole('button', { name: /Chuyển quyền sở hữu/ })).toBeInTheDocument()

    const options = within(within(binh).getByLabelText('Vai trò của binh@example.com')).getAllByRole('option')
    expect(options.map(option => option.textContent)).toEqual(['Quản trị viên', 'Thành viên', 'Người xem'])

    const me = row('an@example.com')
    expect(within(me).queryByRole('button')).not.toBeInTheDocument()
    expect(within(me).queryByRole('combobox')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Rời nhóm' })).not.toBeInTheDocument()
  })

  it('admin: chỉ gán được Thành viên/Người xem; không đụng được admin khác; không có chuyển quyền', async () => {
    await openTeam('admin')

    const binh = row('binh@example.com')
    const options = within(within(binh).getByLabelText('Vai trò của binh@example.com')).getAllByRole('option')
    expect(options.map(option => option.textContent)).toEqual(['Thành viên', 'Người xem'])
    expect(within(binh).queryByRole('button', { name: /Chuyển quyền sở hữu/ })).not.toBeInTheDocument()

    const quan = row('quan@example.com')
    expect(within(quan).queryByRole('combobox')).not.toBeInTheDocument()
    expect(within(quan).queryByRole('button')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Rời nhóm' })).toBeInTheDocument()
  })

  it('member và viewer: chỉ xem, không có điều khiển quản lý, nhưng có Rời nhóm', async () => {
    for (const role of ['member', 'viewer'] as const) {
      fakeServer(role)
      const view = renderWithProviders(<App />, { entries: [`/workspaces/${WORKSPACE_ID}`] })
      await screen.findByRole('list', { name: 'Danh sách thành viên' })

      const list = screen.getByRole('list', { name: 'Danh sách thành viên' })
      expect(within(list).queryByRole('button')).not.toBeInTheDocument()
      expect(within(list).queryByRole('combobox')).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Rời nhóm' })).toBeInTheDocument()
      view.unmount()
    }
  })

  it('nhóm đã lưu trữ: không còn điều khiển quản lý, owner không đổi được ai; non-owner vẫn rời được', async () => {
    await openTeam('owner', { archived: true })
    const list = screen.getByRole('list', { name: 'Danh sách thành viên' })
    expect(within(list).queryByRole('button')).not.toBeInTheDocument()
    expect(within(list).queryByRole('combobox')).not.toBeInTheDocument()
  })

  it('nhóm đã lưu trữ: member vẫn thấy nút Rời nhóm', async () => {
    await openTeam('member', { archived: true })
    expect(screen.getByRole('button', { name: 'Rời nhóm' })).toBeInTheDocument()
  })
})

describe('đổi vai trò', () => {
  it('gửi PATCH đúng body kèm CSRF, rồi danh sách hiện vai trò mới', async () => {
    const user = userEvent.setup()
    const { calls } = await openTeam('owner')

    await user.selectOptions(screen.getByLabelText('Vai trò của binh@example.com'), 'admin')

    await waitFor(() => expect(within(row('binh@example.com')).getByLabelText('Vai trò của binh@example.com')).toHaveValue('admin'))
    const sent = writes(calls)
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({
      method: 'PATCH',
      url: `/api/workspaces/${WORKSPACE_ID}/members/${uid(12)}/role`,
      body: { role: 'admin' },
    })
    expect(sent[0]!.headers['X-CSRF-Token']).toBe(session.csrfToken)
  })

  it('bị 403 (quyền vừa đổi): báo lỗi bằng tiếng Việt rồi tải lại danh sách và chi tiết nhóm', async () => {
    const user = userEvent.setup()
    const { state, calls } = await openTeam('admin')
    state.failNext = apiErrorResponse(403, 'FORBIDDEN')
    state.workspace = { ...state.workspace, role: 'viewer' }

    await user.selectOptions(screen.getByLabelText('Vai trò của binh@example.com'), 'viewer')

    expect(await screen.findByRole('alert')).toHaveTextContent('Bạn không có quyền đổi vai trò')
    await waitFor(() => expect(screen.queryByLabelText('Vai trò của binh@example.com')).not.toBeInTheDocument())
    expect(calls.filter(item => item.url === `/api/workspaces/${WORKSPACE_ID}`).length).toBeGreaterThan(1)
  })

  it('mất mạng: báo không kết nối được, không giả vờ đã đổi', async () => {
    const user = userEvent.setup()
    const { state } = await openTeam('owner')
    state.onWrite = () => {
      throw new TypeError('Failed to fetch')
    }

    await user.selectOptions(screen.getByLabelText('Vai trò của binh@example.com'), 'admin')

    expect(await screen.findByRole('alert')).toHaveTextContent('Không kết nối được máy chủ')
    expect(within(row('binh@example.com')).getByLabelText('Vai trò của binh@example.com')).toHaveValue('member')
  })
})

describe('gỡ thành viên', () => {
  it('cần xác nhận: Hủy thì không gửi gì; Xác nhận gửi DELETE rồi dòng biến mất', async () => {
    const user = userEvent.setup()
    const { calls } = await openTeam('owner')

    await user.click(within(row('binh@example.com')).getByRole('button', { name: /Gỡ/ }))
    expect(screen.getByText('Gỡ binh@example.com khỏi nhóm?')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Hủy' }))
    expect(writes(calls)).toHaveLength(0)
    expect(screen.queryByText('Gỡ binh@example.com khỏi nhóm?')).not.toBeInTheDocument()

    await user.click(within(row('binh@example.com')).getByRole('button', { name: /Gỡ/ }))
    await user.click(screen.getByRole('button', { name: 'Xác nhận gỡ' }))

    await waitFor(() => expect(screen.queryByText('binh@example.com')).not.toBeInTheDocument())
    expect(writes(calls)).toHaveLength(1)
    expect(writes(calls)[0]).toMatchObject({
      method: 'DELETE',
      url: `/api/workspaces/${WORKSPACE_ID}/members/${uid(12)}`,
      body: {},
    })
  })

  it('người đó vừa rời (404): báo rõ và danh sách tải lại', async () => {
    const user = userEvent.setup()
    const { state } = await openTeam('owner')
    state.failNext = apiErrorResponse(404, 'NOT_FOUND')
    state.members = state.members.filter(item => item.user.email !== 'binh@example.com')

    await user.click(within(row('binh@example.com')).getByRole('button', { name: /Gỡ/ }))
    await user.click(screen.getByRole('button', { name: 'Xác nhận gỡ' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Không tìm thấy người này trong nhóm')
    await waitFor(() => expect(screen.queryByText('binh@example.com')).not.toBeInTheDocument())
  })
})

describe('chuyển quyền sở hữu', () => {
  it('cảnh báo hậu quả, gửi đúng userId; xong thì mình thành quản trị viên và mất quyền của owner', async () => {
    const user = userEvent.setup()
    const { calls } = await openTeam('owner')
    expect(screen.getByRole('button', { name: 'Lưu trữ nhóm' })).toBeInTheDocument()

    await user.click(within(row('quan@example.com')).getByRole('button', { name: /Chuyển quyền sở hữu/ }))
    expect(screen.getByText(/bạn trở thành quản trị viên/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Xác nhận chuyển' }))

    await waitFor(() => expect(screen.queryByRole('button', { name: 'Lưu trữ nhóm' })).not.toBeInTheDocument())
    expect(writes(calls)[0]).toMatchObject({
      method: 'POST',
      url: `/api/workspaces/${WORKSPACE_ID}/transfer-owner`,
      body: { userId: uid(11) },
    })
    expect(within(row('quan@example.com')).getByText('Chủ sở hữu')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Rời nhóm' })).toBeInTheDocument()
  })

  it('Hủy thì không gửi gì', async () => {
    const user = userEvent.setup()
    const { calls } = await openTeam('owner')

    await user.click(within(row('quan@example.com')).getByRole('button', { name: /Chuyển quyền sở hữu/ }))
    await user.click(screen.getByRole('button', { name: 'Hủy' }))

    expect(writes(calls)).toHaveLength(0)
  })
})

describe('rời nhóm', () => {
  it('xác nhận rồi rời: gửi POST leave, về danh sách nhóm và xóa cache chi tiết của nhóm', async () => {
    const user = userEvent.setup()
    const { calls } = await openTeam('member')

    await user.click(screen.getByRole('button', { name: 'Rời nhóm' }))
    expect(screen.getByText('Rời nhóm “Nhóm Test”?')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Xác nhận rời nhóm' }))

    expect(await screen.findByRole('heading', { name: 'Workspace của tôi' })).toBeInTheDocument()
    expect(writes(calls)[0]).toMatchObject({ method: 'POST', url: `/api/workspaces/${WORKSPACE_ID}/leave`, body: {} })
  })

  it('Hủy thì ở lại và không gửi gì', async () => {
    const user = userEvent.setup()
    const { calls } = await openTeam('viewer')

    await user.click(screen.getByRole('button', { name: 'Rời nhóm' }))
    await user.click(screen.getByRole('button', { name: 'Hủy' }))

    expect(writes(calls)).toHaveLength(0)
    expect(screen.getByRole('list', { name: 'Danh sách thành viên' })).toBeInTheDocument()
  })

  it('bị từ chối vì là owner (409): hiện hướng dẫn chuyển quyền sở hữu, vẫn ở lại trang', async () => {
    const user = userEvent.setup()
    const { state } = await openTeam('member')
    state.failNext = apiErrorResponse(409, 'OWNER_TRANSFER_REQUIRED')

    await user.click(screen.getByRole('button', { name: 'Rời nhóm' }))
    await user.click(screen.getByRole('button', { name: 'Xác nhận rời nhóm' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('chuyển quyền sở hữu')
    expect(screen.getByRole('list', { name: 'Danh sách thành viên' })).toBeInTheDocument()
  })
})
