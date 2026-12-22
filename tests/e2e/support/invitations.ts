import { expect, type Page } from '@playwright/test'
import { E2E_WEB_ORIGIN } from './env.js'
import { WORKSPACE_DETAIL_URL } from './workspaces.js'

type InviteRole = 'admin' | 'member' | 'viewer'

// Tạo lời mời bằng API qua chính cookie của trang đang đăng nhập (không đi qua giao diện), trả về link mời.
// Dùng khi bài test không kiểm việc tạo lời mời mà chỉ cần có sẵn một lời mời.
export async function inviteViaApi(page: Page, workspaceId: string, email: string, role: InviteRole): Promise<string> {
  const session = await page.request.get('/api/auth/session')
  expect(session.status()).toBe(200)
  const csrfToken = (await session.json()).data.csrfToken as string

  const res = await page.request.post(`/api/workspaces/${workspaceId}/invitations`, {
    headers: { Origin: E2E_WEB_ORIGIN, 'X-TeamBoard-Client': 'web', 'X-CSRF-Token': csrfToken },
    data: { email, role },
  })
  expect(res.status()).toBe(201)
  return (await res.json()).data.acceptUrl as string
}

// Đưa một người dùng ĐÃ đăng nhập vào nhóm bằng đúng luồng thật: chủ nhóm tạo lời mời, người đó mở link và bấm nhận.
// Thay cho việc chèn quyền thẳng vào database như các bài E2E trước khi có chức năng mời.
export async function joinWorkspace(
  ownerPage: Page,
  workspaceId: string,
  memberPage: Page,
  memberEmail: string,
  role: InviteRole,
): Promise<void> {
  const link = await inviteViaApi(ownerPage, workspaceId, memberEmail, role)
  await memberPage.goto(link)
  await memberPage.getByRole('button', { name: 'Nhận lời mời' }).click()
  await expect(memberPage).toHaveURL(WORKSPACE_DETAIL_URL)
}

// Vùng chứa tên nhóm và các nhãn (vai trò, lưu trữ) ở đầu trang chi tiết. Dùng để kiểm nhãn vai trò mà không nhầm
// với chữ cùng tên trong ô chọn vai trò của danh sách thành viên.
export const workspaceHeader = (page: Page) => page.locator('#workspace-heading').locator('..')

export const memberRow = (page: Page, email: string) =>
  page.getByRole('list', { name: 'Danh sách thành viên' }).getByRole('listitem').filter({ hasText: email })

export const invitationRow = (page: Page, email: string) =>
  page.getByRole('list', { name: 'Danh sách lời mời' }).getByRole('listitem').filter({ hasText: email })
