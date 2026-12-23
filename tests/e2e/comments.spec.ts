import { expect, test, type Browser } from '@playwright/test'
import { signUpAndLogin, uniqueEmail } from './support/auth'
import { joinWorkspace } from './support/invitations'
import { createProjectViaApi, writeHeaders } from './support/projects'
import { createTaskViaApi } from './support/tasks'
import { createWorkspaceViaApi } from './support/workspaces'

// Bình luận qua trình duyệt thật → frontend → backend → PostgreSQL.

async function newUser(browser: Browser, label: string) {
  const context = await browser.newContext()
  const page = await context.newPage()
  const email = uniqueEmail(label)
  await signUpAndLogin(page, email)
  return { context, page, email }
}

const commentList = (page: import('@playwright/test').Page) => page.getByRole('list', { name: 'Danh sách bình luận' })

test.describe('Bình luận', () => {
  test('viết, sửa, xóa bình luận; dữ liệu giữ nguyên sau khi tải lại; chữ HTML hiển thị như chữ thường', async ({ page }) => {
    await signUpAndLogin(page, uniqueEmail('chu-binh-luan'))
    const workspaceId = await createWorkspaceViaApi(page, 'Nhóm bình luận')
    const project = await createProjectViaApi(page, workspaceId, 'Dự án')
    const task = await createTaskViaApi(page, workspaceId, project.id, { title: 'Việc có bình luận' })
    await page.goto(`/workspaces/${workspaceId}/tasks/${task.id}`)
    await expect(page.getByText('Chưa có bình luận nào.')).toBeVisible()

    await page.getByLabel('Viết bình luận').fill('  Bình luận đầu tiên  ')
    await page.getByRole('button', { name: 'Gửi bình luận' }).click()
    await expect(commentList(page).getByText('Bình luận đầu tiên')).toBeVisible()
    await expect(page.getByLabel('Viết bình luận')).toHaveValue('')

    await page.getByLabel('Viết bình luận').fill('<img src=x onerror=alert(1)> chữ thường')
    await page.getByRole('button', { name: 'Gửi bình luận' }).click()
    await expect(commentList(page).getByText('<img src=x onerror=alert(1)> chữ thường')).toBeVisible()

    await commentList(page).getByRole('listitem').first().getByRole('button', { name: 'Sửa' }).click()
    await page.getByLabel('Sửa bình luận').fill('Đã chỉnh sửa')
    await page.getByRole('button', { name: 'Lưu bình luận' }).click()
    await expect(commentList(page).getByText('Đã chỉnh sửa')).toBeVisible()
    await expect(commentList(page).getByText(/đã sửa/)).toBeVisible()

    await page.reload()
    await expect(commentList(page).getByText('Đã chỉnh sửa')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Bình luận (2)' })).toBeVisible()

    await commentList(page).getByRole('listitem').first().getByRole('button', { name: 'Xóa' }).click()
    await page.getByRole('button', { name: 'Xác nhận xóa' }).click()
    await expect(page.getByRole('heading', { name: 'Bình luận (1)' })).toBeVisible()
  })

  test('quyền: viewer chỉ đọc; member không sửa/xóa bình luận người khác; admin xóa được nhưng không sửa được', async ({ page, browser }) => {
    await signUpAndLogin(page, uniqueEmail('chu-quyen-bl'))
    const workspaceId = await createWorkspaceViaApi(page, 'Nhóm quyền bình luận')
    const project = await createProjectViaApi(page, workspaceId, 'Dự án')
    const task = await createTaskViaApi(page, workspaceId, project.id, { title: 'Việc kín' })
    const member = await newUser(browser, 'member-bl')
    const viewer = await newUser(browser, 'viewer-bl')
    const admin = await newUser(browser, 'admin-bl')
    await joinWorkspace(page, workspaceId, member.page, member.email, 'member')
    await joinWorkspace(page, workspaceId, viewer.page, viewer.email, 'viewer')
    await joinWorkspace(page, workspaceId, admin.page, admin.email, 'admin')

    const url = `/workspaces/${workspaceId}/tasks/${task.id}`
    await page.goto(url)
    await page.getByLabel('Viết bình luận').fill('Của owner')
    await page.getByRole('button', { name: 'Gửi bình luận' }).click()
    await expect(commentList(page).getByText('Của owner')).toBeVisible()

    await viewer.page.goto(url)
    await expect(commentList(viewer.page).getByText('Của owner')).toBeVisible()
    await expect(viewer.page.getByLabel('Viết bình luận')).toHaveCount(0)
    const denied = await viewer.page.request.post(`/api/workspaces/${workspaceId}/tasks/${task.id}/comments`, {
      headers: await writeHeaders(viewer.page),
      data: { body: 'Lén' },
    })
    expect(denied.status()).toBe(403)

    await member.page.goto(url)
    await expect(member.page.getByLabel('Viết bình luận')).toBeVisible()
    await expect(commentList(member.page).getByRole('button', { name: 'Sửa' })).toHaveCount(0)
    await expect(commentList(member.page).getByRole('button', { name: 'Xóa' })).toHaveCount(0)

    await admin.page.goto(url)
    await expect(commentList(admin.page).getByRole('button', { name: 'Sửa' })).toHaveCount(0)
    await admin.page.getByLabel('Viết bình luận').fill('Của admin')
    await admin.page.getByRole('button', { name: 'Gửi bình luận' }).click()
    await expect(commentList(admin.page).getByText('Của admin')).toBeVisible()
    // Admin xóa được bình luận của owner.
    await commentList(admin.page).getByRole('listitem').first().getByRole('button', { name: 'Xóa' }).click()
    await admin.page.getByRole('button', { name: 'Xác nhận xóa' }).click()
    await expect(commentList(admin.page).getByText('Của owner')).toHaveCount(0)
  })

  test('công việc lưu trữ: bình luận cũ vẫn đọc được nhưng không còn form', async ({ page }) => {
    await signUpAndLogin(page, uniqueEmail('chu-bl-luu-tru'))
    const workspaceId = await createWorkspaceViaApi(page, 'Nhóm bình luận lưu trữ')
    const project = await createProjectViaApi(page, workspaceId, 'Dự án')
    const task = await createTaskViaApi(page, workspaceId, project.id, { title: 'Việc sẽ lưu trữ' })
    await page.goto(`/workspaces/${workspaceId}/tasks/${task.id}`)
    await page.getByLabel('Viết bình luận').fill('Trước khi lưu trữ')
    await page.getByRole('button', { name: 'Gửi bình luận' }).click()
    await expect(commentList(page).getByText('Trước khi lưu trữ')).toBeVisible()
    await page.getByRole('button', { name: 'Lưu trữ công việc' }).click()
    await page.getByRole('button', { name: 'Xác nhận lưu trữ' }).click()
    await expect(page.getByRole('button', { name: 'Khôi phục công việc' })).toBeVisible()
    await expect(commentList(page).getByText('Trước khi lưu trữ')).toBeVisible()
    await expect(page.getByLabel('Viết bình luận')).toHaveCount(0)
    await expect(page.getByText(/Không thể bình luận vì/)).toBeVisible()
  })
})
