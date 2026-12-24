import { expect, test, type Page } from '@playwright/test'
import { signUpAndLogin, uniqueEmail } from './support/auth'
import { createProjectViaApi } from './support/projects'
import { createTaskViaApi, taskList } from './support/tasks'
import { createWorkspaceViaApi } from './support/workspaces'

// Mất mạng và máy chủ không trả lời: giao diện phải báo rõ, giữ nội dung đang gõ, không tự gửi lại thao tác ghi.

const OFFLINE_MESSAGE = 'Không kết nối được máy chủ'

async function setup(page: Page, label: string) {
  await signUpAndLogin(page, uniqueEmail(label))
  const workspaceId = await createWorkspaceViaApi(page, 'Nhóm mạng')
  const project = await createProjectViaApi(page, workspaceId, 'Dự án mạng')
  return { workspaceId, projectId: project.id }
}

async function titlesOnServer(page: Page, workspaceId: string, projectId: string): Promise<string[]> {
  const res = await page.request.get(`/api/workspaces/${workspaceId}/projects/${projectId}/tasks?limit=50`)
  return ((await res.json()).data as { title: string }[]).map(task => task.title)
}

test.describe('Mất mạng', () => {
  test('mất mạng khi tạo việc: báo lỗi ngay, giữ chữ đã gõ, có mạng lại cũng không tự gửi; bấm lại thì tạo đúng một', async ({ page, context }) => {
    const { workspaceId, projectId } = await setup(page, 'mat-mang')
    await page.goto(`/workspaces/${workspaceId}/projects/${projectId}`)
    await page.getByLabel('Tiêu đề công việc').fill('Việc lúc mất mạng')

    await context.setOffline(true)
    await page.getByRole('button', { name: 'Tạo công việc' }).click()
    await expect(page.getByRole('alert')).toContainText(OFFLINE_MESSAGE)
    await expect(page.getByLabel('Tiêu đề công việc')).toHaveValue('Việc lúc mất mạng')

    await context.setOffline(false)
    // Chờ đủ lâu để một yêu cầu bị xếp hàng (nếu có) kịp được gửi.
    await page.waitForTimeout(1500)
    expect(await titlesOnServer(page, workspaceId, projectId)).toEqual([])

    await page.getByRole('button', { name: 'Tạo công việc' }).click()
    await expect(taskList(page).getByRole('link', { name: 'Việc lúc mất mạng' })).toBeVisible()
    expect(await titlesOnServer(page, workspaceId, projectId)).toEqual(['Việc lúc mất mạng'])
  })

  test('máy chủ đã ghi nhưng phản hồi bị mất: báo lỗi và không tự gửi lại (chỉ một công việc)', async ({ page }) => {
    const { workspaceId, projectId } = await setup(page, 'mat-phan-hoi')
    await page.goto(`/workspaces/${workspaceId}/projects/${projectId}`)

    let posts = 0
    await page.route(`**/api/workspaces/${workspaceId}/projects/${projectId}/tasks`, async route => {
      if (route.request().method() !== 'POST') return route.fallback()
      posts += 1
      await route.fetch() // yêu cầu tới máy chủ và được ghi
      await route.abort('connectionreset') // nhưng trình duyệt không nhận được phản hồi
    })
    await page.getByLabel('Tiêu đề công việc').fill('Việc mất phản hồi')
    await page.getByRole('button', { name: 'Tạo công việc' }).click()
    await expect(page.getByRole('alert')).toContainText(OFFLINE_MESSAGE)
    await page.waitForTimeout(1500)
    expect(posts).toBe(1)

    await page.reload()
    await expect(taskList(page).getByRole('link', { name: 'Việc mất phản hồi' })).toHaveCount(1)
  })

  test('kéo thẻ trên bảng khi mất mạng: thẻ về chỗ cũ và có thông báo', async ({ page, context }) => {
    const { workspaceId, projectId } = await setup(page, 'mat-mang-bang')
    await createTaskViaApi(page, workspaceId, projectId, { title: 'Việc A' })
    await page.goto(`/workspaces/${workspaceId}/projects/${projectId}/board`)
    const move = page.getByLabel('Chuyển “Việc A” sang cột')
    await expect(move).toHaveValue('todo')

    await context.setOffline(true)
    await move.selectOption('done')
    await expect(page.getByRole('alert')).toContainText(OFFLINE_MESSAGE)
    await expect(move).toHaveValue('todo')
    await context.setOffline(false)

    const res = await page.request.get(`/api/workspaces/${workspaceId}/projects/${projectId}/tasks?limit=10`)
    expect((await res.json()).data[0].status).toBe('todo')
  })

  test('không tải được danh sách: hiện nút thử lại, mạng trở lại thì bấm là có dữ liệu, không bị đăng xuất', async ({ page }) => {
    const { workspaceId, projectId } = await setup(page, 'loi-tai')
    await createTaskViaApi(page, workspaceId, projectId, { title: 'Việc có sẵn' })

    const pattern = `**/api/workspaces/${workspaceId}/projects/${projectId}/tasks?*`
    await page.route(pattern, route => route.abort('internetdisconnected'))
    await page.goto(`/workspaces/${workspaceId}/projects/${projectId}`)
    await expect(page.getByText(OFFLINE_MESSAGE)).toBeVisible({ timeout: 20_000 })
    await expect(page).not.toHaveURL(/\/login/)

    await page.unroute(pattern)
    await page.getByRole('button', { name: 'Thử lại' }).click()
    await expect(taskList(page).getByRole('link', { name: 'Việc có sẵn' })).toBeVisible()
  })
})
