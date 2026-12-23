import { expect, test, type Browser } from '@playwright/test'
import { signUpAndLogin, uniqueEmail } from './support/auth'
import { joinWorkspace } from './support/invitations'
import { createProjectViaApi, writeHeaders } from './support/projects'
import { createTaskViaApi, userIdOf } from './support/tasks'
import { createWorkspaceViaApi } from './support/workspaces'

// Thông báo qua trình duyệt thật: người này giao việc / bình luận, người kia thấy chuông và trang Thông báo.

async function newUser(browser: Browser, label: string) {
  const context = await browser.newContext()
  const page = await context.newPage()
  const email = uniqueEmail(label)
  await signUpAndLogin(page, email)
  return { context, page, email }
}

test.describe('Thông báo', () => {
  test('được giao việc và có người bình luận: chuông có số, trang Thông báo đúng nội dung, bấm vào là đã đọc', async ({ page, browser }) => {
    const ownerEmail = uniqueEmail('chu-thong-bao')
    await signUpAndLogin(page, ownerEmail)
    const workspaceId = await createWorkspaceViaApi(page, 'Nhóm thông báo')
    const project = await createProjectViaApi(page, workspaceId, 'Dự án báo')
    const lan = await newUser(browser, 'lan-thong-bao')
    await joinWorkspace(page, workspaceId, lan.page, lan.email, 'member')
    const task = await createTaskViaApi(page, workspaceId, project.id, { title: 'Việc cần báo', assigneeUserId: await userIdOf(lan.page) })

    // Chủ bình luận về việc đã giao cho Lan.
    const res = await page.request.post(`/api/workspaces/${workspaceId}/tasks/${task.id}/comments`, {
      headers: await writeHeaders(page),
      data: { body: 'Nhớ làm sớm nhé' },
    })
    expect(res.status()).toBe(201)

    await lan.page.goto('/workspaces')
    await expect(lan.page.getByRole('link', { name: 'Thông báo, 2 chưa đọc' })).toBeVisible()
    // Chủ là người gây ra cả hai sự kiện nên không có thông báo nào cho chủ.
    await page.goto('/workspaces')
    await expect(page.getByRole('link', { name: 'Thông báo', exact: true })).toBeVisible()

    await lan.page.getByRole('link', { name: /Thông báo, 2 chưa đọc/ }).click()
    const list = lan.page.getByRole('list', { name: 'Danh sách thông báo' })
    await expect(list.getByText(new RegExp(`${ownerEmail} đã giao cho bạn công việc “Việc cần báo”`))).toBeVisible()
    await expect(list.getByText(new RegExp(`${ownerEmail} đã bình luận về công việc “Việc cần báo”`))).toBeVisible()
    await expect(list.getByText('Chưa đọc:', { exact: false })).toHaveCount(2)

    await lan.page.getByLabel('Hiển thị').selectOption('unread')
    await expect(list.getByRole('listitem')).toHaveCount(2)

    // Bấm vào một thông báo: sang trang công việc, số chưa đọc giảm.
    await list.getByRole('link', { name: /bình luận/ }).click()
    await expect(lan.page.getByRole('heading', { level: 1, name: 'Việc cần báo' })).toBeVisible()
    await expect(lan.page.getByRole('link', { name: 'Thông báo, 1 chưa đọc' })).toBeVisible()

    // Đọc tất cả.
    await lan.page.goto('/notifications')
    await lan.page.getByRole('button', { name: 'Đánh dấu tất cả đã đọc' }).click()
    await expect(lan.page.getByRole('link', { name: 'Thông báo', exact: true })).toBeVisible()
    await lan.page.getByLabel('Hiển thị').selectOption('unread')
    await expect(lan.page.getByText('Không có thông báo chưa đọc')).toBeVisible()
  })

  test('bị gỡ khỏi nhóm: thông báo của nhóm đó biến mất; thông báo không lộ sang người khác', async ({ page, browser }) => {
    await signUpAndLogin(page, uniqueEmail('chu-go-thong-bao'))
    const workspaceId = await createWorkspaceViaApi(page, 'Nhóm bị gỡ')
    const project = await createProjectViaApi(page, workspaceId, 'Dự án')
    const lan = await newUser(browser, 'lan-bi-go')
    const binh = await newUser(browser, 'binh-khac')
    await joinWorkspace(page, workspaceId, lan.page, lan.email, 'member')
    await createTaskViaApi(page, workspaceId, project.id, { title: 'Việc riêng của Lan', assigneeUserId: await userIdOf(lan.page) })

    await lan.page.goto('/notifications')
    await expect(lan.page.getByText(/Việc riêng của Lan/)).toBeVisible()
    await binh.page.goto('/notifications')
    await expect(binh.page.getByText('Chưa có thông báo nào')).toBeVisible()

    const removed = await page.request.delete(`/api/workspaces/${workspaceId}/members/${await userIdOf(lan.page)}`, {
      headers: await writeHeaders(page),
      data: {},
    })
    expect(removed.status()).toBe(204)
    await lan.page.reload()
    await expect(lan.page.getByText('Chưa có thông báo nào')).toBeVisible()
    await expect(lan.page.getByText(/Việc riêng của Lan/)).toHaveCount(0)
  })

  test('đăng xuất rồi người khác đăng nhập: không còn thấy thông báo của người trước', async ({ page }) => {
    await signUpAndLogin(page, uniqueEmail('chu-cache-thong-bao'))
    const workspaceId = await createWorkspaceViaApi(page, 'Nhóm cache')
    const project = await createProjectViaApi(page, workspaceId, 'Dự án')
    const other = await page.context().browser()!.newContext()
    const otherPage = await other.newPage()
    const otherEmail = uniqueEmail('nguoi-nhan')
    await signUpAndLogin(otherPage, otherEmail)
    await joinWorkspace(page, workspaceId, otherPage, otherEmail, 'member')
    await createTaskViaApi(page, workspaceId, project.id, { title: 'Việc của người nhận', assigneeUserId: await userIdOf(otherPage) })

    await otherPage.goto('/notifications')
    await expect(otherPage.getByText(/Việc của người nhận/)).toBeVisible()
    await otherPage.getByRole('button', { name: 'Đăng xuất' }).click()
    await expect(otherPage).toHaveURL(/\/login/)
    await signUpAndLogin(otherPage, uniqueEmail('nguoi-ke-tiep'))
    await otherPage.goto('/notifications')
    await expect(otherPage.getByText('Chưa có thông báo nào')).toBeVisible()
    await expect(otherPage.getByText(/Việc của người nhận/)).toHaveCount(0)
  })
})
