import { expect, test, type Browser, type Page } from '@playwright/test'
import { signUpAndLogin, uniqueEmail } from './support/auth'
import { joinWorkspace } from './support/invitations'
import { createProjectViaApi, writeHeaders } from './support/projects'
import { createTaskViaApi } from './support/tasks'
import { createWorkspaceViaApi } from './support/workspaces'

// Bảng Kanban qua trình duyệt thật: kéo thả bằng chuột, nút bàn phím, lưu thứ tự, xung đột giữa hai người.

async function newUser(browser: Browser, label: string) {
  const context = await browser.newContext()
  const page = await context.newPage()
  const email = uniqueEmail(label)
  await signUpAndLogin(page, email)
  return { context, page, email }
}

const column = (page: Page, name: string) => page.getByRole('list', { name: `Cột ${name}` })
const titlesOf = async (page: Page, name: string) => {
  const list = column(page, name)
  if ((await list.count()) === 0) return []
  return list.getByRole('listitem').getByRole('link').allTextContents()
}

async function setup(page: Page, label: string) {
  await signUpAndLogin(page, uniqueEmail(label))
  const workspaceId = await createWorkspaceViaApi(page, 'Nhóm bảng')
  const project = await createProjectViaApi(page, workspaceId, 'Dự án bảng')
  const a = await createTaskViaApi(page, workspaceId, project.id, { title: 'Việc A' })
  const b = await createTaskViaApi(page, workspaceId, project.id, { title: 'Việc B' })
  const c = await createTaskViaApi(page, workspaceId, project.id, { title: 'Việc C' })
  const x = await createTaskViaApi(page, workspaceId, project.id, { title: 'Việc X', status: 'in_progress' })
  return { workspaceId, project, a, b, c, x, url: `/workspaces/${workspaceId}/projects/${project.id}/board` }
}

test.describe('Bảng Kanban', () => {
  test('mở bảng từ trang dự án; các cột đúng thứ tự tạo; nút Lên/Xuống và chọn cột lưu bền sau khi tải lại', async ({ page }) => {
    const s = await setup(page, 'chu-bang')
    await page.goto(`/workspaces/${s.workspaceId}/projects/${s.project.id}`)
    await page.getByRole('link', { name: 'Xem dạng bảng' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Bảng: Dự án bảng' })).toBeVisible()
    await expect.poll(() => titlesOf(page, 'Cần làm')).toEqual(['Việc A', 'Việc B', 'Việc C'])
    await expect.poll(() => titlesOf(page, 'Đang làm')).toEqual(['Việc X'])

    await page.getByRole('button', { name: 'Đưa “Việc C” lên trên' }).click()
    await expect.poll(() => titlesOf(page, 'Cần làm')).toEqual(['Việc A', 'Việc C', 'Việc B'])
    await page.getByLabel('Chuyển “Việc A” sang cột').selectOption('in_progress')
    await expect.poll(() => titlesOf(page, 'Đang làm')).toEqual(['Việc X', 'Việc A'])

    await page.reload()
    await expect.poll(() => titlesOf(page, 'Cần làm')).toEqual(['Việc C', 'Việc B'])
    await expect.poll(() => titlesOf(page, 'Đang làm')).toEqual(['Việc X', 'Việc A'])

    // Danh sách công việc phản ánh trạng thái mới (đã đổi cột = đổi status).
    await page.goto(`/workspaces/${s.workspaceId}/projects/${s.project.id}`)
    await page.getByLabel('Lọc trạng thái').selectOption('in_progress')
    await expect(page.getByRole('list', { name: 'Danh sách công việc' }).getByRole('listitem')).toHaveCount(2)
  })

  test('kéo thả bằng chuột: sang cột khác, vào đúng vị trí giữa cột, lên đầu cột', async ({ page }) => {
    const s = await setup(page, 'chu-keo-tha')
    await page.goto(s.url)
    await expect(column(page, 'Cần làm')).toBeVisible()

    // Kéo A sang cột Đang làm, thả lên thẻ X: A chèn vào vị trí của X (đẩy X xuống).
    await column(page, 'Cần làm').getByRole('listitem').filter({ hasText: 'Việc A' }).dragTo(
      column(page, 'Đang làm').getByRole('listitem').filter({ hasText: 'Việc X' }),
    )
    await expect.poll(() => titlesOf(page, 'Đang làm')).toEqual(['Việc A', 'Việc X'])
    await expect.poll(() => titlesOf(page, 'Cần làm')).toEqual(['Việc B', 'Việc C'])

    // Kéo C lên thẻ B: C lên đầu cột.
    await column(page, 'Cần làm').getByRole('listitem').filter({ hasText: 'Việc C' }).dragTo(
      column(page, 'Cần làm').getByRole('listitem').filter({ hasText: 'Việc B' }),
    )
    await expect.poll(() => titlesOf(page, 'Cần làm')).toEqual(['Việc C', 'Việc B'])

    // Kéo B vào khoảng trống của cột Hoàn thành (cột trống).
    await column(page, 'Cần làm').getByRole('listitem').filter({ hasText: 'Việc B' }).dragTo(
      page.getByRole('heading', { name: /Hoàn thành/ }).locator('..'),
    )
    await expect.poll(() => titlesOf(page, 'Hoàn thành')).toEqual(['Việc B'])

    await page.reload()
    await expect.poll(() => titlesOf(page, 'Đang làm')).toEqual(['Việc A', 'Việc X'])
    await expect.poll(() => titlesOf(page, 'Cần làm')).toEqual(['Việc C'])
    await expect.poll(() => titlesOf(page, 'Hoàn thành')).toEqual(['Việc B'])
  })

  test('hai người cùng kéo một thẻ: người sau (bảng đã cũ) nhận cảnh báo, bảng tải lại đúng thực tế rồi thử lại được', async ({ page, browser }) => {
    const s = await setup(page, 'chu-bang-xung-dot')
    const binh = await newUser(browser, 'binh-bang')
    await joinWorkspace(page, s.workspaceId, binh.page, binh.email, 'member')
    await page.goto(s.url)
    await binh.page.goto(s.url)
    await expect(column(binh.page, 'Cần làm')).toBeVisible()

    await page.getByLabel('Chuyển “Việc A” sang cột').selectOption('done')
    await expect.poll(() => titlesOf(page, 'Hoàn thành')).toEqual(['Việc A'])

    // Bình vẫn thấy A ở cột cũ (chưa tải lại) và kéo nó sang Đang làm với version cũ.
    await binh.page.getByLabel('Chuyển “Việc A” sang cột').selectOption('in_progress')
    await expect(binh.page.getByRole('alert')).toContainText('Bảng vừa được người khác thay đổi')
    await expect.poll(() => titlesOf(binh.page, 'Hoàn thành')).toEqual(['Việc A'])

    // Sau khi bảng đã tải lại, Bình thao tác bình thường.
    await binh.page.getByLabel('Chuyển “Việc A” sang cột').selectOption('in_progress')
    await expect.poll(() => titlesOf(binh.page, 'Đang làm')).toEqual(['Việc X', 'Việc A'])
  })

  test('viewer chỉ xem bảng; API move bị từ chối 403; người ngoài nhóm nhận 404', async ({ page, browser }) => {
    const s = await setup(page, 'chu-bang-quyen')
    const viewer = await newUser(browser, 'xem-bang')
    await joinWorkspace(page, s.workspaceId, viewer.page, viewer.email, 'viewer')
    await viewer.page.goto(s.url)
    await expect.poll(() => titlesOf(viewer.page, 'Cần làm')).toEqual(['Việc A', 'Việc B', 'Việc C'])
    await expect(viewer.page.getByRole('button', { name: /lên trên/ })).toHaveCount(0)
    await expect(viewer.page.getByLabel(/sang cột/)).toHaveCount(0)
    await expect(viewer.page.getByText(/chỉ xem được bảng/)).toBeVisible()

    const denied = await viewer.page.request.post(`/api/workspaces/${s.workspaceId}/tasks/${s.a.id}/move`, {
      headers: await writeHeaders(viewer.page),
      data: { version: 1, status: 'done', afterTaskId: null },
    })
    expect(denied.status()).toBe(403)

    const outsider = await newUser(browser, 'ngoai-bang')
    await outsider.page.goto(s.url)
    await expect(outsider.page.getByText('Không tìm thấy dự án')).toBeVisible()
  })

  test('dự án lưu trữ: bảng chỉ xem; màn hình 360px không tràn ngang', async ({ page }) => {
    const s = await setup(page, 'chu-bang-hep')
    await page.setViewportSize({ width: 360, height: 740 })
    await page.goto(s.url)
    await expect(column(page, 'Cần làm')).toBeVisible()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow).toBeLessThanOrEqual(0)

    await page.goto(`/workspaces/${s.workspaceId}/projects/${s.project.id}`)
    await page.getByRole('button', { name: 'Lưu trữ dự án' }).click()
    await page.getByRole('button', { name: 'Xác nhận lưu trữ' }).click()
    await expect(page.getByRole('button', { name: 'Khôi phục dự án' })).toBeVisible()
    await page.goto(s.url)
    await expect(page.getByText(/Nhóm hoặc dự án đã được lưu trữ/)).toBeVisible()
    await expect(page.getByRole('button', { name: /lên trên/ })).toHaveCount(0)
  })
})
