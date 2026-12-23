import { expect, test, type Browser } from '@playwright/test'
import { signUpAndLogin, uniqueEmail } from './support/auth'
import { joinWorkspace } from './support/invitations'
import { createProjectViaApi, writeHeaders } from './support/projects'
import { createTaskViaApi } from './support/tasks'
import { createWorkspaceViaApi } from './support/workspaces'

// Nhật ký hoạt động qua trình duyệt thật: thao tác của hai người đều xuất hiện đúng người, đúng thứ tự.

async function newUser(browser: Browser, label: string) {
  const context = await browser.newContext()
  const page = await context.newPage()
  const email = uniqueEmail(label)
  await signUpAndLogin(page, email)
  return { context, page, email }
}

test.describe('Nhật ký hoạt động', () => {
  test('sửa, bình luận, đính kèm tệp của hai người: lịch sử đúng người, mới nhất ở trên; nhóm có dòng hoạt động chung', async ({ page, browser }) => {
    const ownerEmail = uniqueEmail('chu-nhat-ky')
    await signUpAndLogin(page, ownerEmail)
    const workspaceId = await createWorkspaceViaApi(page, 'Nhóm nhật ký')
    const project = await createProjectViaApi(page, workspaceId, 'Dự án nhật ký')
    const task = await createTaskViaApi(page, workspaceId, project.id, { title: 'Việc có lịch sử' })
    const lan = await newUser(browser, 'lan-nhat-ky')
    await joinWorkspace(page, workspaceId, lan.page, lan.email, 'member')

    // Chủ đổi trạng thái qua API; Lan bình luận và đính kèm tệp qua giao diện.
    const res = await page.request.patch(`/api/workspaces/${workspaceId}/tasks/${task.id}`, {
      headers: await writeHeaders(page),
      data: { version: task.version, status: 'in_progress' },
    })
    expect(res.status()).toBe(200)

    await lan.page.goto(`/workspaces/${workspaceId}/tasks/${task.id}`)
    await lan.page.getByLabel('Viết bình luận').fill('Mình nhận việc này')
    await lan.page.getByRole('button', { name: 'Gửi bình luận' }).click()
    await expect(lan.page.getByText('Mình nhận việc này')).toBeVisible()
    await lan.page.getByLabel('Thêm tệp đính kèm').setInputFiles({ name: 'ghi-chu.txt', mimeType: 'text/plain', buffer: Buffer.from('ghi chú') })
    await expect(lan.page.getByRole('link', { name: 'ghi-chu.txt' })).toBeVisible()

    // Lịch sử tự làm mới ngay trên trang của Lan (không cần tải lại), mới nhất ở trên cùng.
    const history = lan.page.getByRole('list', { name: 'Lịch sử hoạt động của công việc' })
    await expect(history.getByRole('listitem')).toHaveCount(4)
    await expect(history.getByRole('listitem').nth(0)).toContainText(`${lan.email} đã đính kèm tệp “ghi-chu.txt”`)
    await expect(history.getByRole('listitem').nth(1)).toContainText(`${lan.email} đã bình luận`)
    await expect(history.getByRole('listitem').nth(2)).toContainText(`${ownerEmail} đã chuyển trạng thái từ “Cần làm” sang “Đang làm”`)
    await expect(history.getByRole('listitem').nth(3)).toContainText(`${ownerEmail} đã tạo công việc`)

    // Chủ thấy cùng lịch sử, và dòng hoạt động chung ở trang nhóm có liên kết tới việc.
    await page.goto(`/workspaces/${workspaceId}`)
    const feed = page.getByRole('list', { name: 'Hoạt động gần đây của nhóm' })
    await expect(feed.getByRole('listitem')).toHaveCount(4)
    await feed.getByRole('link', { name: 'Việc có lịch sử' }).first().click()
    await expect(page.getByRole('heading', { level: 1, name: 'Việc có lịch sử' })).toBeVisible()
    await expect(page.getByRole('list', { name: 'Lịch sử hoạt động của công việc' }).getByRole('listitem')).toHaveCount(4)
    await lan.context.close()
  })

  test('sửa trên giao diện rồi lưu trữ: các thay đổi hiện đúng câu, người xem (viewer) cũng đọc được', async ({ page, browser }) => {
    await signUpAndLogin(page, uniqueEmail('chu-nhat-ky-2'))
    const workspaceId = await createWorkspaceViaApi(page, 'Nhóm nhật ký 2')
    const project = await createProjectViaApi(page, workspaceId, 'Dự án')
    const task = await createTaskViaApi(page, workspaceId, project.id, { title: 'Việc cần sửa' })
    const viewer = await newUser(browser, 'viewer-nhat-ky')
    await joinWorkspace(page, workspaceId, viewer.page, viewer.email, 'viewer')

    await page.goto(`/workspaces/${workspaceId}/tasks/${task.id}`)
    await page.getByLabel('Tiêu đề').fill('Việc đã đổi tên')
    await page.getByLabel('Hạn hoàn thành').fill('2030-01-05')
    await page.getByRole('button', { name: 'Lưu thay đổi' }).click()
    const history = page.getByRole('list', { name: 'Lịch sử hoạt động của công việc' })
    await expect(history.getByText('đã đổi tiêu đề')).toBeVisible()
    await expect(history.getByText('đã đặt hạn 05/01/2030')).toBeVisible()

    await page.getByRole('button', { name: 'Lưu trữ công việc' }).click()
    await page.getByRole('button', { name: 'Xác nhận lưu trữ' }).click()
    await expect(history.getByText('đã lưu trữ công việc')).toBeVisible()

    await viewer.page.goto(`/workspaces/${workspaceId}/tasks/${task.id}`)
    const seen = viewer.page.getByRole('list', { name: 'Lịch sử hoạt động của công việc' })
    await expect(seen.getByRole('listitem')).toHaveCount(4)
    await expect(seen.getByText('đã lưu trữ công việc')).toBeVisible()
    await viewer.context.close()
  })
})
