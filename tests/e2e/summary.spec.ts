import { expect, test } from '@playwright/test'
import { signUpAndLogin, uniqueEmail } from './support/auth'
import { createProjectViaApi, writeHeaders } from './support/projects'
import { createTaskViaApi, userIdOf } from './support/tasks'
import { createWorkspaceViaApi } from './support/workspaces'

// Tổng quan nhóm qua trình duyệt thật: số liệu đúng và tự cập nhật khi việc thay đổi.

test.describe('Tổng quan nhóm', () => {
  test('đếm đúng theo trạng thái, quá hạn, chưa giao, việc của tôi; đổi trạng thái thì số đổi theo', async ({ page }) => {
    await signUpAndLogin(page, uniqueEmail('chu-tong-quan'))
    const workspaceId = await createWorkspaceViaApi(page, 'Nhóm tổng quan')
    const project = await createProjectViaApi(page, workspaceId, 'Dự án')
    const me = await userIdOf(page)
    await createTaskViaApi(page, workspaceId, project.id, { title: 'Quá hạn của tôi', assigneeUserId: me, dueDate: '2000-01-01' })
    const open = await createTaskViaApi(page, workspaceId, project.id, { title: 'Chưa giao', status: 'todo' })
    await createTaskViaApi(page, workspaceId, project.id, { title: 'Đã xong', status: 'done', dueDate: '2000-01-01' })

    await page.goto(`/workspaces/${workspaceId}`)
    const stats = page.getByLabel('Số công việc theo trạng thái')
    const value = (label: string) => stats.getByText(label, { exact: true }).locator('xpath=following-sibling::dd[1]')
    await expect(value('Cần làm')).toHaveText('2')
    await expect(value('Hoàn thành')).toHaveText('1')
    await expect(value('Dự án')).toHaveText('1')
    // Việc "Đã xong" có hạn đã qua nhưng không tính quá hạn.
    await expect(value('Quá hạn')).toHaveText('1')
    await expect(value('Chưa giao')).toHaveText('1')
    await expect(value('Việc của tôi (đang mở)')).toHaveText('1')
    await expect(value('Của tôi, quá hạn')).toHaveText('1')

    // Hoàn thành việc "Chưa giao" ở trang chi tiết rồi quay lại: số tự cập nhật.
    const res = await page.request.patch(`/api/workspaces/${workspaceId}/tasks/${open.id}`, {
      headers: await writeHeaders(page),
      data: { version: open.version, status: 'done' },
    })
    expect(res.status()).toBe(200)
    await page.reload()
    await expect(value('Hoàn thành')).toHaveText('2')
    await expect(value('Chưa giao')).toHaveText('0')

    await page.getByRole('link', { name: 'Xem việc của tôi' }).click()
    await expect(page).toHaveURL(new RegExp(`/workspaces/${workspaceId}/my-tasks$`))
  })

  test('lưu trữ dự án: việc trong dự án không còn được tính', async ({ page }) => {
    await signUpAndLogin(page, uniqueEmail('chu-tong-quan-2'))
    const workspaceId = await createWorkspaceViaApi(page, 'Nhóm tổng quan 2')
    const project = await createProjectViaApi(page, workspaceId, 'Dự án sắp cất')
    await createTaskViaApi(page, workspaceId, project.id, { title: 'Việc 1' })
    await createTaskViaApi(page, workspaceId, project.id, { title: 'Việc 2' })
    await page.goto(`/workspaces/${workspaceId}`)
    const stats = page.getByLabel('Số công việc theo trạng thái')
    const value = (label: string) => stats.getByText(label, { exact: true }).locator('xpath=following-sibling::dd[1]')
    await expect(value('Cần làm')).toHaveText('2')

    const archived = await page.request.post(`/api/workspaces/${workspaceId}/projects/${project.id}/archive`, {
      headers: await writeHeaders(page),
      data: { version: 1 },
    })
    expect(archived.status()).toBe(200)
    await page.reload()
    await expect(value('Cần làm')).toHaveText('0')
    await expect(value('Dự án')).toHaveText('0')
  })
})
