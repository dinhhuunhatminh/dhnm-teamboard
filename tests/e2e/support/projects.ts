import { expect, type Page } from '@playwright/test'
import { E2E_WEB_ORIGIN } from './env.js'

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
export const PROJECT_DETAIL_URL = new RegExp(`/workspaces/${UUID}/projects/${UUID}$`)

export async function csrfOf(page: Page): Promise<string> {
  return (await (await page.request.get('/api/auth/session')).json()).data.csrfToken as string
}

// Header mà thao tác ghi bằng API cần (docs/API.md mục 2); trình duyệt tự đặt Origin khi bấm nút, API thì khai báo tay.
export async function writeHeaders(page: Page): Promise<Record<string, string>> {
  return { Origin: E2E_WEB_ORIGIN, 'X-TeamBoard-Client': 'web', 'X-CSRF-Token': await csrfOf(page) }
}

// Tạo nhanh dự án bằng API qua cookie của trang đang đăng nhập. Dùng khi bài test không kiểm việc tạo.
export async function createProjectViaApi(
  page: Page,
  workspaceId: string,
  name: string,
  description = '',
): Promise<{ id: string; version: number }> {
  const res = await page.request.post(`/api/workspaces/${workspaceId}/projects`, {
    headers: await writeHeaders(page),
    data: { name, description },
  })
  expect(res.status()).toBe(201)
  return (await res.json()).data as { id: string; version: number }
}

// Tạo dự án bằng giao diện (đúng như người dùng) từ trang chi tiết nhóm.
export async function createProjectViaUi(page: Page, name: string, description = ''): Promise<void> {
  await page.getByLabel('Tên dự án').first().fill(name)
  if (description) await page.getByLabel('Mô tả', { exact: true }).first().fill(description)
  await page.getByRole('button', { name: 'Tạo dự án' }).click()
}

export const projectList = (page: Page) => page.getByRole('list', { name: 'Danh sách dự án' })
