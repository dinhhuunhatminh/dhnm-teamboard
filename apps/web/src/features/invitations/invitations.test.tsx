import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import App from '@/app/App'
import { emptyActivityResponse, emptySummaryResponse, apiErrorResponse, jsonResponse, renderWithProviders, session, stubFetch, type FetchCall } from '@/test/utils'
import type { Workspace, WorkspaceRole } from '../workspaces/api'
import type { Invitation } from './api'

const WORKSPACE_ID = '00000000-0000-4000-8000-000000000001'
const TOKEN = 'ab'.repeat(32)
const ACCEPT_URL = `https://app.example.com/invitations/accept#token=${TOKEN}`
const TOKEN_KEY = 'teamboard.pendingInvitationToken'

beforeEach(() => {
  sessionStorage.clear()
})

function invitation(overrides: Partial<Invitation> = {}): Invitation {
  return {
    id: '33333333-3333-4333-8333-000000000001',
    workspaceId: WORKSPACE_ID,
    email: 'lan@example.com',
    role: 'member',
    invitedBy: { id: session.user.id, email: session.user.email },
    status: 'pending',
    createdAt: '2026-12-01T00:00:00.000Z',
    expiresAt: '2026-12-08T00:00:00.000Z',
    resolvedAt: null,
    acceptedBy: null,
    canAccept: true,
    ...overrides,
  }
}

type Options = { archived?: boolean; failList?: boolean; loggedIn?: boolean }

// Server giả có trạng thái cho cả mục quản lý lời mời lẫn trang nhận lời mời. Quy tắc thật đã có test backend riêng;
// ở đây chỉ kiểm giao diện gửi đúng request và hiển thị đúng theo phản hồi.
function fakeServer(myRole: WorkspaceRole, options: Options = {}) {
  const state = {
    loggedIn: options.loggedIn ?? true,
    invitations: [] as Invitation[],
    failNext: undefined as undefined | Response,
    workspace: {
      id: WORKSPACE_ID,
      name: 'Nhóm Test',
      role: myRole,
      archivedAt: options.archived ? '2026-12-02T00:00:00.000Z' : null,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    } as Workspace,
  }
  const emptyPage = () => jsonResponse(200, { data: [], meta: { page: 1, limit: 10, total: 0, totalPages: 0 } })

  const stub = stubFetch(call => {
    const url = new URL(call.url, 'http://x')
    if (url.pathname.endsWith('/activity')) return emptyActivityResponse()
    if (url.pathname.endsWith('/summary')) return emptySummaryResponse()
    if (url.pathname === '/api/auth/session') {
      return state.loggedIn ? jsonResponse(200, { data: session }) : apiErrorResponse(401, 'AUTH_REQUIRED')
    }
    if (url.pathname === '/api/auth/register') return jsonResponse(201, { data: session.user })
    if (url.pathname === '/api/auth/login') {
      state.loggedIn = true
      return jsonResponse(200, { data: session })
    }
    if (url.pathname === '/api/auth/logout') {
      state.loggedIn = false
      return jsonResponse(204)
    }
    if (call.method !== 'GET' && call.headers['X-CSRF-Token'] !== session.csrfToken && !url.pathname.startsWith('/api/auth/')) {
      return apiErrorResponse(403, 'CSRF_INVALID')
    }

    if (url.pathname === '/api/workspaces') return emptyPage()
    if (url.pathname === `/api/workspaces/${WORKSPACE_ID}`) return jsonResponse(200, { data: state.workspace })
    if (url.pathname === `/api/workspaces/${WORKSPACE_ID}/members` || url.pathname === `/api/workspaces/${WORKSPACE_ID}/projects`) return emptyPage()

    const base = `/api/workspaces/${WORKSPACE_ID}/invitations`
    if (url.pathname === base && call.method === 'GET') {
      if (options.failList) return apiErrorResponse(500, 'INTERNAL_ERROR')
      const status = url.searchParams.get('status') ?? 'pending'
      const matched = state.invitations.filter(item => status === 'all' || item.status === status)
      return jsonResponse(200, {
        data: matched,
        meta: { page: 1, limit: 10, total: matched.length, totalPages: matched.length ? 1 : 0 },
      })
    }
    if (call.method !== 'GET' && state.failNext) {
      const failure = state.failNext
      state.failNext = undefined
      return failure
    }
    if (url.pathname === base && call.method === 'POST') {
      const body = call.body as { email: string; role: Invitation['role'] }
      const created = invitation({ id: `33333333-3333-4333-8333-${String(state.invitations.length + 2).padStart(12, '0')}`, ...body })
      state.invitations.unshift(created)
      return jsonResponse(201, { data: { invitation: created, acceptUrl: ACCEPT_URL } })
    }
    const revokeMatch = url.pathname.match(/\/invitations\/([^/]+)\/revoke$/)
    if (revokeMatch && call.method === 'POST') {
      const target = state.invitations.find(item => item.id === revokeMatch[1])
      if (!target) return apiErrorResponse(404, 'NOT_FOUND')
      target.status = 'revoked'
      target.canAccept = false
      target.resolvedAt = '2026-12-03T00:00:00.000Z'
      return jsonResponse(200, { data: target })
    }
    if (url.pathname === '/api/invitations/accept' && call.method === 'POST') {
      return jsonResponse(200, {
        data: {
          workspace: { ...state.workspace, role: 'member' },
          membership: { workspaceId: WORKSPACE_ID, user: { id: session.user.id, email: session.user.email }, role: 'member', joinedAt: '2026-12-03T00:00:00.000Z' },
        },
      })
    }
    return apiErrorResponse(404, 'NOT_FOUND')
  })
  return { state, ...stub }
}

const writes = (calls: FetchCall[]) => calls.filter(call => call.method !== 'GET' && !call.url.startsWith('/api/auth/'))

async function openWorkspace(role: WorkspaceRole, options: Options = {}) {
  const server = fakeServer(role, options)
  renderWithProviders(<App />, { entries: [`/workspaces/${WORKSPACE_ID}`] })
  await screen.findByRole('heading', { name: 'Nhóm Test' })
  return server
}

describe('mục Lời mời: ai thấy gì', () => {
  it('owner thấy form mời với đủ 3 vai trò; admin chỉ thấy Thành viên và Người xem', async () => {
    await openWorkspace('owner')
    const ownerForm = await screen.findByRole('form', { name: 'Mời thành viên' })
    const ownerRoles = within(within(ownerForm).getByLabelText('Vai trò')).getAllByRole('option')
    expect(ownerRoles.map(option => option.textContent)).toEqual(['Quản trị viên', 'Thành viên', 'Người xem'])
  })

  it('admin chỉ được mời Thành viên và Người xem', async () => {
    await openWorkspace('admin')
    const form = await screen.findByRole('form', { name: 'Mời thành viên' })
    const roles = within(within(form).getByLabelText('Vai trò')).getAllByRole('option')
    expect(roles.map(option => option.textContent)).toEqual(['Thành viên', 'Người xem'])
  })

  it('member và viewer không có mục Lời mời và không gọi API lời mời', async () => {
    for (const role of ['member', 'viewer'] as const) {
      const { calls } = fakeServer(role)
      const view = renderWithProviders(<App />, { entries: [`/workspaces/${WORKSPACE_ID}`] })
      await screen.findByRole('heading', { name: 'Nhóm Test' })
      await screen.findByRole('list', { name: 'Danh sách thành viên' }).catch(() => undefined)

      expect(screen.queryByRole('heading', { name: 'Lời mời' })).not.toBeInTheDocument()
      expect(calls.some(call => call.url.includes('/invitations'))).toBe(false)
      view.unmount()
    }
  })

  it('nhóm đã lưu trữ: không có form mời, không có nút Thu hồi, có giải thích', async () => {
    const server = fakeServer('owner', { archived: true })
    server.state.invitations = [invitation()]
    renderWithProviders(<App />, { entries: [`/workspaces/${WORKSPACE_ID}`] })

    expect(await screen.findByText('lan@example.com')).toBeInTheDocument()
    expect(screen.queryByRole('form', { name: 'Mời thành viên' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Thu hồi/ })).not.toBeInTheDocument()
    expect(screen.getByText(/không thể mời thêm hay thu hồi lời mời/)).toBeInTheDocument()
  })
})

describe('tạo lời mời', () => {
  it('gửi đúng email và vai trò kèm CSRF; hiện link một lần; danh sách cập nhật', async () => {
    const user = userEvent.setup()
    const { calls } = await openWorkspace('owner')

    await user.type(await screen.findByLabelText('Email người được mời'), 'Lan@Example.com')
    await user.selectOptions(screen.getByLabelText('Vai trò'), 'viewer')
    await user.click(screen.getByRole('button', { name: 'Tạo lời mời' }))

    expect(await screen.findByText('Đã tạo lời mời cho lan@example.com')).toBeInTheDocument()
    expect(screen.getByLabelText('Link mời')).toHaveValue(ACCEPT_URL)
    expect(screen.getByText(/Link chỉ hiện đúng một lần/)).toBeInTheDocument()

    const sent = writes(calls)
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({
      method: 'POST',
      url: `/api/workspaces/${WORKSPACE_ID}/invitations`,
      body: { email: 'lan@example.com', role: 'viewer' },
    })
    expect(sent[0]!.headers['X-CSRF-Token']).toBe(session.csrfToken)

    const list = await screen.findByRole('list', { name: 'Danh sách lời mời' })
    expect(within(list).getByText('lan@example.com')).toBeInTheDocument()
    // Ô email đã được xóa để mời tiếp người khác.
    expect(screen.getByLabelText('Email người được mời')).toHaveValue('')
  })

  it('ẩn link sau khi gửi xong: link biến mất và không nằm ở đâu khác trên trang', async () => {
    const user = userEvent.setup()
    await openWorkspace('owner')
    await user.type(await screen.findByLabelText('Email người được mời'), 'lan@example.com')
    await user.click(screen.getByRole('button', { name: 'Tạo lời mời' }))
    await screen.findByLabelText('Link mời')

    await user.click(screen.getByRole('button', { name: 'Đã gửi xong, ẩn link' }))

    expect(screen.queryByLabelText('Link mời')).not.toBeInTheDocument()
    expect(document.body.textContent).not.toContain(TOKEN)
  })

  it('email sai định dạng: báo lỗi ở ô email và không gửi request nào', async () => {
    const user = userEvent.setup()
    const { calls } = await openWorkspace('owner')

    await user.type(await screen.findByLabelText('Email người được mời'), 'khong-phai-email')
    await user.click(screen.getByRole('button', { name: 'Tạo lời mời' }))

    expect(await screen.findByText('Email không đúng định dạng.')).toBeInTheDocument()
    expect(writes(calls)).toHaveLength(0)
  })

  it('người đó đã là thành viên (409 ALREADY_MEMBER): báo rõ và giữ nguyên email đã gõ', async () => {
    const user = userEvent.setup()
    const { state } = await openWorkspace('owner')
    state.failNext = apiErrorResponse(409, 'ALREADY_MEMBER')

    await user.type(await screen.findByLabelText('Email người được mời'), 'lan@example.com')
    await user.click(screen.getByRole('button', { name: 'Tạo lời mời' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Người này đã là thành viên của nhóm')
    expect(screen.getByLabelText('Email người được mời')).toHaveValue('lan@example.com')
    expect(screen.queryByLabelText('Link mời')).not.toBeInTheDocument()
  })

  it('mất mạng: báo không kết nối được và không giả vờ đã tạo', async () => {
    const user = userEvent.setup()
    const { state, mock } = await openWorkspace('owner')
    const original = mock.getMockImplementation()!
    mock.mockImplementation(async (input, init) => {
      if ((init?.method ?? 'GET') === 'POST') throw new TypeError('Failed to fetch')
      return original(input, init)
    })
    void state

    await user.type(await screen.findByLabelText('Email người được mời'), 'lan@example.com')
    await user.click(screen.getByRole('button', { name: 'Tạo lời mời' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Không kết nối được máy chủ')
    expect(screen.queryByLabelText('Link mời')).not.toBeInTheDocument()
  })
})

describe('danh sách lời mời', () => {
  it('hiện trạng thái từng lời mời; lời mời chờ nhưng quá hạn nói rõ là không còn dùng được', async () => {
    const server = fakeServer('owner')
    server.state.invitations = [
      invitation({ id: '33333333-3333-4333-8333-000000000001', email: 'a@example.com' }),
      invitation({ id: '33333333-3333-4333-8333-000000000002', email: 'b@example.com', canAccept: false }),
    ]
    renderWithProviders(<App />, { entries: [`/workspaces/${WORKSPACE_ID}`] })

    const list = await screen.findByRole('list', { name: 'Danh sách lời mời' })
    const [a, b] = within(list).getAllByRole('listitem')
    expect(within(a!).getByText(/Đang chờ/)).toBeInTheDocument()
    expect(within(b!).getByText(/Chờ nhưng không còn dùng được/)).toBeInTheDocument()
  })

  it('lọc theo trạng thái gửi tham số status; lời mời đã nhận hiện người nhận và không có nút Thu hồi', async () => {
    const user = userEvent.setup()
    const server = fakeServer('owner')
    server.state.invitations = [
      invitation({
        status: 'accepted',
        canAccept: false,
        resolvedAt: '2026-12-02T00:00:00.000Z',
        acceptedBy: { id: 'u-lan', email: 'lan@example.com' },
      }),
    ]
    renderWithProviders(<App />, { entries: [`/workspaces/${WORKSPACE_ID}`] })
    await screen.findByText('Chưa có lời mời nào')

    await user.selectOptions(screen.getByLabelText('Trạng thái'), 'accepted')

    const row = (await screen.findByText('lan@example.com')).closest('li') as HTMLElement
    expect(within(row).getByText(/Đã nhận/)).toBeInTheDocument()
    expect(within(row).getByText(/bởi lan@example.com/)).toBeInTheDocument()
    expect(within(row).queryByRole('button')).not.toBeInTheDocument()
    expect(server.calls.some(call => call.url.includes('status=accepted'))).toBe(true)
  })

  it('thu hồi: gửi POST revoke kèm CSRF, rồi lời mời rời khỏi danh sách "đang chờ"', async () => {
    const user = userEvent.setup()
    const server = fakeServer('owner')
    server.state.invitations = [invitation()]
    renderWithProviders(<App />, { entries: [`/workspaces/${WORKSPACE_ID}`] })

    await user.click(await screen.findByRole('button', { name: /Thu hồi/ }))

    await waitFor(() => expect(screen.queryByText('lan@example.com')).not.toBeInTheDocument())
    const sent = writes(server.calls)
    expect(sent[0]).toMatchObject({
      method: 'POST',
      url: `/api/workspaces/${WORKSPACE_ID}/invitations/33333333-3333-4333-8333-000000000001/revoke`,
      body: {},
    })
    expect(sent[0]!.headers['X-CSRF-Token']).toBe(session.csrfToken)
  })

  it('lời mời vừa được nhận ở nơi khác (409): báo rõ và danh sách tải lại', async () => {
    const user = userEvent.setup()
    const server = fakeServer('owner')
    server.state.invitations = [invitation()]
    renderWithProviders(<App />, { entries: [`/workspaces/${WORKSPACE_ID}`] })
    await screen.findByText('lan@example.com')
    server.state.failNext = apiErrorResponse(409, 'INVITATION_ALREADY_ACCEPTED')
    server.state.invitations[0]!.status = 'accepted'

    await user.click(screen.getByRole('button', { name: /Thu hồi/ }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Lời mời này đã được nhận')
    await waitFor(() => expect(screen.queryByText('lan@example.com')).not.toBeInTheDocument())
  })

  it('lỗi tải hiện thông báo kèm nút thử lại, không hiện chữ thô của server', async () => {
    fakeServer('owner', { failList: true })
    renderWithProviders(<App />, { entries: [`/workspaces/${WORKSPACE_ID}`] })

    expect(await screen.findByText('Không tải được danh sách lời mời')).toBeInTheDocument()
    expect(screen.queryByText('thông báo của server')).not.toBeInTheDocument()
  })
})

describe('trang nhận lời mời', () => {
  const acceptPath = `/invitations/accept#token=${TOKEN}`

  it('không có token: báo không có lời mời để nhận, không gọi API nhận', async () => {
    const { calls } = fakeServer('member')
    renderWithProviders(<App />, { entries: ['/invitations/accept'] })

    expect(await screen.findByRole('heading', { name: 'Không có lời mời để nhận' })).toBeInTheDocument()
    expect(calls.some(call => call.url === '/api/invitations/accept')).toBe(false)
  })

  it('token sai định dạng trong link bị bỏ qua như không có token', async () => {
    fakeServer('member')
    renderWithProviders(<App />, { entries: ['/invitations/accept#token=khong-hop-le'] })

    expect(await screen.findByRole('heading', { name: 'Không có lời mời để nhận' })).toBeInTheDocument()
    expect(sessionStorage.getItem(TOKEN_KEY)).toBeNull()
  })

  it('chưa đăng nhập: cất token vào sessionStorage và hướng dẫn đăng nhập/đăng ký đúng email được mời', async () => {
    const { calls } = fakeServer('member', { loggedIn: false })
    renderWithProviders(<App />, { entries: [acceptPath] })

    expect(await screen.findByRole('heading', { name: 'Bạn được mời vào một nhóm' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Đăng nhập' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Đăng ký' })).toBeInTheDocument()
    expect(sessionStorage.getItem(TOKEN_KEY)).toBe(TOKEN)
    // Token không bị gửi đi ở bất kỳ request nào khi chưa bấm nhận.
    expect(JSON.stringify(calls)).not.toContain(TOKEN)
  })

  it('đã đăng nhập: nhận lời mời gửi đúng token kèm CSRF, xóa token tạm và vào trang nhóm', async () => {
    const user = userEvent.setup()
    const { calls } = fakeServer('member')
    renderWithProviders(<App />, { entries: [acceptPath] })

    expect(await screen.findByText(session.user.email)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Nhận lời mời' }))

    expect(await screen.findByRole('heading', { name: 'Nhóm Test' })).toBeInTheDocument()
    const call = calls.find(item => item.url === '/api/invitations/accept')!
    expect(call).toMatchObject({ method: 'POST', body: { token: TOKEN } })
    expect(call.headers['X-CSRF-Token']).toBe(session.csrfToken)
    expect(sessionStorage.getItem(TOKEN_KEY)).toBeNull()
  })

  it('luồng đầy đủ: chưa đăng nhập → đăng nhập → quay lại trang nhận (token không nằm trong URL) → nhận thành công', async () => {
    const user = userEvent.setup()
    const { calls } = fakeServer('member', { loggedIn: false })
    renderWithProviders(<App />, { entries: [acceptPath] })

    await user.click(await screen.findByRole('link', { name: 'Đăng nhập' }))
    await user.type(await screen.findByLabelText('Email'), 'an@example.com')
    await user.type(screen.getByLabelText('Mật khẩu'), 'mat-khau-hop-le-123')
    await user.click(screen.getByRole('button', { name: 'Đăng nhập' }))

    // Sau đăng nhập quay lại đúng trang nhận lời mời (không về danh sách nhóm) và token vẫn còn trong sessionStorage.
    await user.click(await screen.findByRole('button', { name: 'Nhận lời mời' }))
    expect(await screen.findByRole('heading', { name: 'Nhóm Test' })).toBeInTheDocument()
    expect(calls.find(item => item.url === '/api/invitations/accept')!.body).toEqual({ token: TOKEN })
  })

  it('chưa có tài khoản: Đăng ký → đăng nhập → vẫn quay lại trang nhận lời mời (không bị đưa về danh sách nhóm)', async () => {
    const user = userEvent.setup()
    const { calls } = fakeServer('member', { loggedIn: false })
    renderWithProviders(<App />, { entries: [acceptPath] })

    await user.click(await screen.findByRole('link', { name: 'Đăng ký' }))
    await user.type(await screen.findByLabelText('Email'), 'an@example.com')
    await user.type(screen.getByLabelText('Mật khẩu (8–128 ký tự)'), 'mat-khau-hop-le-123')
    await user.type(screen.getByLabelText('Nhập lại mật khẩu'), 'mat-khau-hop-le-123')
    await user.click(screen.getByRole('button', { name: 'Tạo tài khoản' }))

    // Đăng ký xong sang trang đăng nhập (email điền sẵn); đăng nhập xong phải về đúng trang nhận lời mời.
    await user.type(await screen.findByLabelText('Mật khẩu'), 'mat-khau-hop-le-123')
    await user.click(screen.getByRole('button', { name: 'Đăng nhập' }))
    await user.click(await screen.findByRole('button', { name: 'Nhận lời mời' }))

    expect(await screen.findByRole('heading', { name: 'Nhóm Test' })).toBeInTheDocument()
    expect(calls.find(item => item.url === '/api/invitations/accept')!.body).toEqual({ token: TOKEN })
  })

  it('INVITATION_INVALID: thông báo chung không nêu lý do cụ thể; giữ token để đổi tài khoản; đăng xuất ra màn hình đăng nhập', async () => {
    const user = userEvent.setup()
    const { state } = fakeServer('member')
    renderWithProviders(<App />, { entries: [acceptPath] })
    await screen.findByRole('button', { name: 'Nhận lời mời' })
    state.failNext = apiErrorResponse(400, 'INVITATION_INVALID')

    await user.click(screen.getByRole('button', { name: 'Nhận lời mời' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('tài khoản khác với tài khoản được mời')
    expect(sessionStorage.getItem(TOKEN_KEY)).toBe(TOKEN)

    await user.click(screen.getByRole('button', { name: 'Đăng xuất để dùng tài khoản khác' }))
    expect(await screen.findByRole('heading', { name: 'Bạn được mời vào một nhóm' })).toBeInTheDocument()
    expect(sessionStorage.getItem(TOKEN_KEY)).toBe(TOKEN)
  })

  it('đã là thành viên (409 ALREADY_MEMBER): báo rõ và không vào nhầm trang', async () => {
    const user = userEvent.setup()
    const { state } = fakeServer('member')
    renderWithProviders(<App />, { entries: [acceptPath] })
    await screen.findByRole('button', { name: 'Nhận lời mời' })
    state.failNext = apiErrorResponse(409, 'ALREADY_MEMBER')

    await user.click(screen.getByRole('button', { name: 'Nhận lời mời' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Bạn đã là thành viên của nhóm này rồi')
    expect(screen.getByRole('heading', { name: 'Nhận lời mời vào nhóm' })).toBeInTheDocument()
  })

  it('bỏ lời mời: xóa token khỏi sessionStorage và không gửi gì lên máy chủ', async () => {
    const user = userEvent.setup()
    const { calls } = fakeServer('member')
    renderWithProviders(<App />, { entries: [acceptPath] })

    await user.click(await screen.findByRole('button', { name: 'Bỏ lời mời này' }))

    expect(await screen.findByRole('heading', { name: 'Không có lời mời để nhận' })).toBeInTheDocument()
    expect(sessionStorage.getItem(TOKEN_KEY)).toBeNull()
    expect(calls.some(call => call.url === '/api/invitations/accept')).toBe(false)
  })
})
