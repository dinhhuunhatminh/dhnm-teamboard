import { expect, type APIRequestContext, type Page } from '@playwright/test'
import { E2E_WEB_ORIGIN } from './env.js'
import { PASSWORD } from './auth.js'

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
export const WORKSPACE_DETAIL_URL = new RegExp(`/workspaces/${UUID}$`)

// Header mà thao tác ghi cần (docs/API.md mục 2). Origin do trình duyệt tự đặt khi bấm nút, nhưng request tạo dữ liệu
// mẫu đi bằng API nên phải khai báo tay.
function writeHeaders(csrfToken?: string): Record<string, string> {
  return {
    Origin: E2E_WEB_ORIGIN,
    'X-TeamBoard-Client': 'web',
    ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {}),
  }
}

// Tạo nhóm bằng giao diện (đúng như người dùng) và trả về id lấy từ URL trang chi tiết.
export async function createWorkspaceViaUi(page: Page, name: string): Promise<string> {
  await page.goto('/workspaces')
  await page.getByRole('textbox', { name: 'Tên nhóm' }).fill(name)
  await page.getByRole('button', { name: 'Tạo nhóm' }).click()
  await expect(page).toHaveURL(WORKSPACE_DETAIL_URL)
  return page.url().split('/').pop()!
}

// Tạo nhanh dữ liệu mẫu bằng API qua chính cookie của trang đang đăng nhập (không đi qua giao diện).
// Dùng khi bài test không kiểm việc tạo mà chỉ cần có sẵn nhiều nhóm.
export async function createWorkspaceViaApi(page: Page, name: string): Promise<string> {
  const session = await page.request.get('/api/auth/session')
  expect(session.status()).toBe(200)
  const csrfToken = (await session.json()).data.csrfToken as string

  const res = await page.request.post('/api/workspaces', { headers: writeHeaders(csrfToken), data: { name } })
  expect(res.status()).toBe(201)
  return (await res.json()).data.id as string
}

// Đăng ký tài khoản bằng API trên một context riêng (không đụng cookie của trang), để chuẩn bị người dùng thứ hai
// mà không phải đăng xuất người đang thao tác.
export async function registerViaApi(request: APIRequestContext, email: string): Promise<void> {
  const res = await request.post('/api/auth/register', { headers: writeHeaders(), data: { email, password: PASSWORD } })
  expect(res.status()).toBe(201)
}
