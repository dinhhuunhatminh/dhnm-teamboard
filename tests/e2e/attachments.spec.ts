import { expect, test, type Browser } from '@playwright/test'
import { signUpAndLogin, uniqueEmail } from './support/auth'
import { joinWorkspace } from './support/invitations'
import { createProjectViaApi } from './support/projects'
import { createTaskViaApi } from './support/tasks'
import { createWorkspaceViaApi } from './support/workspaces'

// Tệp đính kèm qua trình duyệt thật: tải lên bằng ô chọn tệp, tải về đúng nội dung, quyền xóa theo vai trò.

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('anh-gia')])
const PDF = Buffer.from('%PDF-1.4\nnoi dung that cua tep E2E')

async function newUser(browser: Browser, label: string) {
  const context = await browser.newContext()
  const page = await context.newPage()
  const email = uniqueEmail(label)
  await signUpAndLogin(page, email)
  return { context, page, email }
}

test.describe('Tệp đính kèm', () => {
  test('tải lên, tải về đúng nội dung, xóa; tệp sai loại bị từ chối ngay', async ({ page }) => {
    await signUpAndLogin(page, uniqueEmail('chu-tep'))
    const workspaceId = await createWorkspaceViaApi(page, 'Nhóm tệp')
    const project = await createProjectViaApi(page, workspaceId, 'Dự án tệp')
    const task = await createTaskViaApi(page, workspaceId, project.id, { title: 'Việc có tệp' })
    await page.goto(`/workspaces/${workspaceId}/tasks/${task.id}`)
    await expect(page.getByText('Chưa có tệp đính kèm nào.')).toBeVisible()

    await page.getByLabel('Thêm tệp đính kèm').setInputFiles({ name: 'Hợp đồng.pdf', mimeType: 'application/pdf', buffer: PDF })
    const list = page.getByRole('list', { name: 'Danh sách tệp đính kèm' })
    await expect(list.getByRole('link', { name: 'Hợp đồng.pdf' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Tệp đính kèm (1)' })).toBeVisible()

    // Tải về: đúng nội dung và tên tệp, trình duyệt coi là tệp tải xuống.
    const downloadPromise = page.waitForEvent('download')
    await list.getByRole('link', { name: 'Hợp đồng.pdf' }).click()
    const download = await downloadPromise
    expect(download.suggestedFilename()).toBe('Hợp đồng.pdf')
    const path = await download.path()
    expect((await import('node:fs')).readFileSync(path!).equals(PDF)).toBe(true)

    // Tệp khai là PNG nhưng nội dung là chữ: trình duyệt cho gửi, máy chủ từ chối vì chữ ký không khớp.
    await page.getByLabel('Thêm tệp đính kèm').setInputFiles({ name: 'gia.png', mimeType: 'image/png', buffer: Buffer.from('khong phai anh') })
    await expect(page.getByRole('alert')).toContainText('Tệp không hợp lệ')
    await expect(list.getByRole('listitem')).toHaveCount(1)

    // Loại không cho phép bị chặn ngay ở trình duyệt.
    await page.getByLabel('Thêm tệp đính kèm').setInputFiles({ name: 'x.html', mimeType: 'text/html', buffer: Buffer.from('<b>x</b>') })
    await expect(page.getByRole('alert')).toContainText('Chỉ đính kèm được')

    await page.getByRole('button', { name: 'Xóa Hợp đồng.pdf' }).click()
    await page.getByRole('button', { name: 'Xác nhận xóa Hợp đồng.pdf' }).click()
    await expect(page.getByText('Chưa có tệp đính kèm nào.')).toBeVisible()
    // Sau khi xóa, đường dẫn tải về không còn dùng được.
    expect((await (await page.request.get(`/api/workspaces/${workspaceId}/tasks/${task.id}/attachments`)).json()).data).toHaveLength(0)
  })

  test('đường dẫn tải về luôn là dạng tải xuống, không chạy được trong trang', async ({ page }) => {
    await signUpAndLogin(page, uniqueEmail('chu-tep-2'))
    const workspaceId = await createWorkspaceViaApi(page, 'Nhóm tệp 2')
    const project = await createProjectViaApi(page, workspaceId, 'Dự án')
    const task = await createTaskViaApi(page, workspaceId, project.id, { title: 'Việc' })
    await page.goto(`/workspaces/${workspaceId}/tasks/${task.id}`)
    await page.getByLabel('Thêm tệp đính kèm').setInputFiles({ name: 'ghi-chu.txt', mimeType: 'text/plain', buffer: Buffer.from('<script>alert(1)</script>') })
    const link = page.getByRole('link', { name: 'ghi-chu.txt' })
    await expect(link).toBeVisible()
    const res = await page.request.get((await link.getAttribute('href'))!)
    expect(res.status()).toBe(200)
    expect(res.headers()['content-disposition']).toMatch(/^attachment;/)
    expect(res.headers()['x-content-type-options']).toBe('nosniff')
    expect(res.headers()['content-security-policy']).toContain('sandbox')
  })

  test('member xóa được tệp của mình, không xóa được của người khác; viewer chỉ xem và tải', async ({ page, browser }) => {
    await signUpAndLogin(page, uniqueEmail('chu-tep-3'))
    const workspaceId = await createWorkspaceViaApi(page, 'Nhóm tệp 3')
    const project = await createProjectViaApi(page, workspaceId, 'Dự án')
    const task = await createTaskViaApi(page, workspaceId, project.id, { title: 'Việc nhiều người' })
    const member = await newUser(browser, 'member-tep')
    const viewer = await newUser(browser, 'viewer-tep')
    await joinWorkspace(page, workspaceId, member.page, member.email, 'member')
    await joinWorkspace(page, workspaceId, viewer.page, viewer.email, 'viewer')

    await page.goto(`/workspaces/${workspaceId}/tasks/${task.id}`)
    await page.getByLabel('Thêm tệp đính kèm').setInputFiles({ name: 'cua-chu.png', mimeType: 'image/png', buffer: PNG })
    await expect(page.getByRole('link', { name: 'cua-chu.png' })).toBeVisible()

    await member.page.goto(`/workspaces/${workspaceId}/tasks/${task.id}`)
    await expect(member.page.getByRole('link', { name: 'cua-chu.png' })).toBeVisible()
    await expect(member.page.getByRole('button', { name: 'Xóa cua-chu.png' })).toHaveCount(0)
    await member.page.getByLabel('Thêm tệp đính kèm').setInputFiles({ name: 'cua-member.png', mimeType: 'image/png', buffer: PNG })
    await expect(member.page.getByRole('button', { name: 'Xóa cua-member.png' })).toBeVisible()

    await viewer.page.goto(`/workspaces/${workspaceId}/tasks/${task.id}`)
    await expect(viewer.page.getByRole('link', { name: 'cua-member.png' })).toBeVisible()
    await expect(viewer.page.getByLabel('Thêm tệp đính kèm')).toHaveCount(0)
    await expect(viewer.page.getByRole('button', { name: /^Xóa / })).toHaveCount(0)
    const res = await viewer.page.request.get(`/api/workspaces/${workspaceId}/tasks/${task.id}/attachments`)
    expect((await res.json()).data).toHaveLength(2)

    // Chủ (owner) xóa được tệp của member.
    await page.reload()
    await page.getByRole('button', { name: 'Xóa cua-member.png' }).click()
    await page.getByRole('button', { name: 'Xác nhận xóa cua-member.png' }).click()
    await expect(page.getByRole('link', { name: 'cua-member.png' })).toHaveCount(0)
    await member.context.close()
    await viewer.context.close()
  })

  test('công việc đã lưu trữ: không thêm, không xóa tệp', async ({ page }) => {
    await signUpAndLogin(page, uniqueEmail('chu-tep-4'))
    const workspaceId = await createWorkspaceViaApi(page, 'Nhóm tệp 4')
    const project = await createProjectViaApi(page, workspaceId, 'Dự án')
    const task = await createTaskViaApi(page, workspaceId, project.id, { title: 'Việc sẽ lưu trữ' })
    await page.goto(`/workspaces/${workspaceId}/tasks/${task.id}`)
    await page.getByLabel('Thêm tệp đính kèm').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: PNG })
    await expect(page.getByRole('link', { name: 'a.png' })).toBeVisible()
    await page.getByRole('button', { name: 'Lưu trữ công việc' }).click()
    await page.getByRole('button', { name: 'Xác nhận lưu trữ' }).click()
    await expect(page.getByText(/Không thể thay đổi tệp vì/)).toBeVisible()
    await expect(page.getByLabel('Thêm tệp đính kèm')).toHaveCount(0)
    await expect(page.getByRole('link', { name: 'a.png' })).toBeVisible()
  })
})
