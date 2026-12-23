import { expect, test, type Browser } from '@playwright/test'
import { signUpAndLogin, uniqueEmail } from './support/auth'
import { joinWorkspace, memberRow } from './support/invitations'
import { createProjectViaApi, writeHeaders } from './support/projects'
import { createTaskViaApi, taskList, userIdOf } from './support/tasks'
import { createWorkspaceViaApi } from './support/workspaces'

// Công việc qua trình duyệt thật → frontend → backend → PostgreSQL. Người dùng vào nhóm bằng luồng mời thật.

async function newUser(browser: Browser, label: string) {
  const context = await browser.newContext()
  const page = await context.newPage()
  const email = uniqueEmail(label)
  await signUpAndLogin(page, email)
  return { context, page, email }
}

test.describe('Tạo, giao, sửa, lưu trữ', () => {
  test('owner tạo việc có người giao và hạn trên giao diện, mở chi tiết, sửa, lưu trữ rồi khôi phục', async ({ page, browser }) => {
    const ownerEmail = uniqueEmail('chu-viec')
    await signUpAndLogin(page, ownerEmail)
    const workspaceId = await createWorkspaceViaApi(page, 'Nhóm có việc')
    const project = await createProjectViaApi(page, workspaceId, 'Dự án việc')
    const lan = await newUser(browser, 'lan-viec')
    await joinWorkspace(page, workspaceId, lan.page, lan.email, 'member')
    const viewer = await newUser(browser, 'xem-viec')
    await joinWorkspace(page, workspaceId, viewer.page, viewer.email, 'viewer')

    await page.goto(`/workspaces/${workspaceId}/projects/${project.id}`)
    await expect(page.getByText('Chưa có công việc nào')).toBeVisible()

    // Ô chọn người giao có owner và Lan, không có viewer.
    const select = page.getByLabel('Người được giao').first()
    await expect(select.getByRole('option', { name: new RegExp(lan.email) })).toHaveCount(1)
    await expect(select.getByRole('option', { name: new RegExp(viewer.email) })).toHaveCount(0)

    await page.getByLabel('Tiêu đề công việc').fill('  Viết báo cáo quý  ')
    await page.getByLabel('Mô tả công việc').fill('Số liệu tháng 11')
    await select.selectOption({ label: lan.email })
    await page.getByLabel('Hạn hoàn thành').fill('2030-12-31')
    await page.getByRole('button', { name: 'Tạo công việc' }).click()
    await expect(taskList(page).getByRole('link', { name: 'Viết báo cáo quý' })).toBeVisible()
    await expect(taskList(page)).toContainText(`Giao cho ${lan.email}`)
    await expect(taskList(page)).toContainText('Hạn 31/12/2030')

    await taskList(page).getByRole('link', { name: 'Viết báo cáo quý' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Viết báo cáo quý' })).toBeVisible()
    await page.getByLabel('Trạng thái công việc').selectOption('in_progress')
    await page.getByLabel('Người được giao').selectOption('')
    await page.getByRole('button', { name: 'Lưu thay đổi' }).click()
    await expect(page.getByText('Chưa giao cho ai')).toBeVisible()
    await expect(page.getByText('Đang làm').first()).toBeVisible()

    await page.reload()
    await expect(page.getByText('Chưa giao cho ai')).toBeVisible()

    await page.getByRole('button', { name: 'Lưu trữ công việc' }).click()
    await page.getByRole('button', { name: 'Xác nhận lưu trữ' }).click()
    await expect(page.getByRole('button', { name: 'Khôi phục công việc' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Lưu thay đổi' })).toHaveCount(0)

    await page.getByRole('link', { name: 'Về dự án' }).click()
    await expect(page.getByText('Chưa có công việc nào')).toBeVisible()
    await page.getByLabel('Lọc lưu trữ').selectOption('archived')
    await expect(taskList(page).getByRole('link', { name: 'Viết báo cáo quý' })).toBeVisible()
    await taskList(page).getByRole('link', { name: 'Viết báo cáo quý' }).click()
    await page.getByRole('button', { name: 'Khôi phục công việc' }).click()
    await expect(page.getByRole('button', { name: 'Lưu thay đổi' })).toBeVisible()
  })

  test('tiêu đề rỗng, quá dài hoặc hạn không có thật bị chặn, không tạo việc nào', async ({ page }) => {
    await signUpAndLogin(page, uniqueEmail('chu-form-viec'))
    const workspaceId = await createWorkspaceViaApi(page, 'Nhóm kiểm form việc')
    const project = await createProjectViaApi(page, workspaceId, 'Dự án')
    await page.goto(`/workspaces/${workspaceId}/projects/${project.id}`)

    await page.getByRole('button', { name: 'Tạo công việc' }).click()
    await expect(page.getByText('Vui lòng nhập tiêu đề công việc.')).toBeVisible()
    await page.getByLabel('Tiêu đề công việc').fill('a'.repeat(121))
    await page.getByRole('button', { name: 'Tạo công việc' }).click()
    await expect(page.getByText('Tiêu đề tối đa 120 ký tự.')).toBeVisible()
    await expect(page.getByText('Chưa có công việc nào')).toBeVisible()

    // Backend cũng từ chối ngày không có thật dù đi vòng qua form.
    const res = await page.request.post(`/api/workspaces/${workspaceId}/projects/${project.id}/tasks`, {
      headers: await writeHeaders(page),
      data: { title: 'Ngày ảo', description: '', status: 'todo', assigneeUserId: null, dueDate: '2026-02-30' },
    })
    expect(res.status()).toBe(400)
  })
})

test.describe('Tìm, lọc, sắp xếp, phân trang, Việc của tôi', () => {
  test('lọc theo trạng thái và người giao, tìm theo từ khóa, phân trang 10 việc mỗi trang', async ({ page }) => {
    await signUpAndLogin(page, uniqueEmail('chu-loc'))
    const workspaceId = await createWorkspaceViaApi(page, 'Nhóm lọc việc')
    const project = await createProjectViaApi(page, workspaceId, 'Dự án lọc')
    const me = await userIdOf(page)
    for (let i = 1; i <= 11; i += 1) {
      await createTaskViaApi(page, workspaceId, project.id, { title: `Việc số ${String(i).padStart(2, '0')}` })
    }
    await createTaskViaApi(page, workspaceId, project.id, { title: 'Việc xong rồi', status: 'done', assigneeUserId: me })

    await page.goto(`/workspaces/${workspaceId}/projects/${project.id}`)
    await expect(page.getByText('Trang 1 / 2')).toBeVisible()
    await expect(taskList(page).getByRole('listitem')).toHaveCount(10)
    await page.getByRole('button', { name: 'Trang sau' }).click()
    await expect(page.getByText('Trang 2 / 2')).toBeVisible()
    await expect(taskList(page).getByRole('listitem')).toHaveCount(2)

    await page.getByLabel('Lọc trạng thái').selectOption('done')
    await expect(taskList(page).getByRole('listitem')).toHaveCount(1)
    await expect(taskList(page)).toContainText('Việc xong rồi')

    await page.getByLabel('Lọc trạng thái').selectOption('all')
    await page.getByLabel('Lọc người được giao').selectOption('unassigned')
    await expect(page.getByText('Trang 1 / 2')).toBeVisible()
    await page.getByLabel('Lọc người được giao').selectOption('all')

    await page.getByLabel('Tìm công việc').fill('số 07')
    await page.getByRole('button', { name: 'Tìm', exact: true }).click()
    await expect(taskList(page).getByRole('listitem')).toHaveCount(1)
    await expect(taskList(page)).toContainText('Việc số 07')
    await page.getByLabel('Tìm công việc').fill('không có từ này')
    await page.getByRole('button', { name: 'Tìm', exact: true }).click()
    await expect(page.getByText('Không có công việc nào khớp')).toBeVisible()
  })

  test('"Việc của tôi" gom việc được giao cho mình ở mọi dự án trong nhóm, không lẫn việc của người khác', async ({ page, browser }) => {
    await signUpAndLogin(page, uniqueEmail('chu-cua-toi'))
    const workspaceId = await createWorkspaceViaApi(page, 'Nhóm việc của tôi')
    const a = await createProjectViaApi(page, workspaceId, 'Dự án Một')
    const b = await createProjectViaApi(page, workspaceId, 'Dự án Hai')
    const lan = await newUser(browser, 'lan-cua-toi')
    await joinWorkspace(page, workspaceId, lan.page, lan.email, 'member')
    const lanId = await userIdOf(lan.page)
    const me = await userIdOf(page)
    await createTaskViaApi(page, workspaceId, a.id, { title: 'Của tôi ở Một', assigneeUserId: me })
    await createTaskViaApi(page, workspaceId, b.id, { title: 'Của tôi ở Hai', assigneeUserId: me })
    await createTaskViaApi(page, workspaceId, a.id, { title: 'Của Lan', assigneeUserId: lanId })

    await page.goto(`/workspaces/${workspaceId}`)
    await page.getByRole('link', { name: 'Việc của tôi' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Việc của tôi' })).toBeVisible()
    await expect(taskList(page).getByRole('listitem')).toHaveCount(2)
    await expect(taskList(page)).toContainText('Của tôi ở Một')
    await expect(taskList(page)).toContainText('Của tôi ở Hai')
    await expect(taskList(page)).not.toContainText('Của Lan')
    await expect(taskList(page)).toContainText('Dự án Một')
  })
})

test.describe('Quyền', () => {
  test('viewer chỉ xem: không có form tạo, trang chi tiết không có nút sửa; API từ chối ghi; người ngoài nhóm nhận 404', async ({ page, browser }) => {
    await signUpAndLogin(page, uniqueEmail('chu-quyen-viec'))
    const workspaceId = await createWorkspaceViaApi(page, 'Nhóm quyền việc')
    const project = await createProjectViaApi(page, workspaceId, 'Dự án quyền')
    const task = await createTaskViaApi(page, workspaceId, project.id, { title: 'Việc kín' })
    const viewer = await newUser(browser, 'xem-quyen')
    await joinWorkspace(page, workspaceId, viewer.page, viewer.email, 'viewer')

    await viewer.page.goto(`/workspaces/${workspaceId}/projects/${project.id}`)
    await expect(taskList(viewer.page).getByRole('link', { name: 'Việc kín' })).toBeVisible()
    await expect(viewer.page.getByRole('button', { name: 'Tạo công việc' })).toHaveCount(0)
    await taskList(viewer.page).getByRole('link', { name: 'Việc kín' }).click()
    await expect(viewer.page.getByText(/chỉ xem được công việc/)).toBeVisible()
    await expect(viewer.page.getByRole('button', { name: 'Lưu thay đổi' })).toHaveCount(0)

    const denied = await viewer.page.request.patch(`/api/workspaces/${workspaceId}/tasks/${task.id}`, {
      headers: await writeHeaders(viewer.page),
      data: { version: 1, title: 'Lén sửa' },
    })
    expect(denied.status()).toBe(403)

    const outsider = await newUser(browser, 'ngoai-viec')
    const hidden = await outsider.page.request.get(`/api/workspaces/${workspaceId}/tasks/${task.id}`)
    expect(hidden.status()).toBe(404)
    await outsider.page.goto(`/workspaces/${workspaceId}/tasks/${task.id}`)
    await expect(outsider.page.getByText('Không tìm thấy công việc')).toBeVisible()
  })
})

test.describe('Xung đột và nợ từ thành viên', () => {
  test('hai người cùng sửa một việc: người lưu sau nhận cảnh báo xung đột, giữ chữ đang gõ, rồi ghi đè hoặc dùng bản mới', async ({ page, browser }) => {
    await signUpAndLogin(page, uniqueEmail('chu-xung-dot-viec'))
    const workspaceId = await createWorkspaceViaApi(page, 'Nhóm xung đột việc')
    const project = await createProjectViaApi(page, workspaceId, 'Dự án')
    const task = await createTaskViaApi(page, workspaceId, project.id, { title: 'Bản gốc' })
    const binh = await newUser(browser, 'binh-xung-dot')
    await joinWorkspace(page, workspaceId, binh.page, binh.email, 'member')

    const url = `/workspaces/${workspaceId}/tasks/${task.id}`
    await page.goto(url)
    await binh.page.goto(url)
    await expect(page.getByLabel('Tiêu đề công việc')).toHaveValue('Bản gốc')
    await expect(binh.page.getByLabel('Tiêu đề công việc')).toHaveValue('Bản gốc')

    await page.getByLabel('Tiêu đề công việc').fill('Bản của chủ')
    await page.getByRole('button', { name: 'Lưu thay đổi' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Bản của chủ' })).toBeVisible()

    await binh.page.getByLabel('Tiêu đề công việc').fill('Bản của Bình')
    await binh.page.getByRole('button', { name: 'Lưu thay đổi' }).click()
    await expect(binh.page.getByText(/vừa thay đổi ở nơi khác/)).toBeVisible()
    await expect(binh.page.getByLabel('Tiêu đề công việc')).toHaveValue('Bản của Bình')

    await binh.page.getByRole('button', { name: 'Dùng bản mới nhất' }).click()
    await expect(binh.page.getByLabel('Tiêu đề công việc')).toHaveValue('Bản của chủ')
    await binh.page.getByLabel('Tiêu đề công việc').fill('Bình sửa lại')
    await binh.page.getByRole('button', { name: 'Lưu thay đổi' }).click()
    await expect(binh.page.getByRole('heading', { level: 1, name: 'Bình sửa lại' })).toBeVisible()
  })

  test('gỡ thành viên, hạ xuống viewer hoặc rời nhóm: việc của họ trở thành "Chưa giao"', async ({ page, browser }) => {
    await signUpAndLogin(page, uniqueEmail('chu-no-viec'))
    const workspaceId = await createWorkspaceViaApi(page, 'Nhóm trả nợ')
    const project = await createProjectViaApi(page, workspaceId, 'Dự án')
    const removed = await newUser(browser, 'bi-go')
    const demoted = await newUser(browser, 'bi-ha')
    const leaver = await newUser(browser, 'tu-roi')
    for (const guest of [removed, demoted, leaver]) await joinWorkspace(page, workspaceId, guest.page, guest.email, 'member')
    await createTaskViaApi(page, workspaceId, project.id, { title: 'Việc của người bị gỡ', assigneeUserId: await userIdOf(removed.page) })
    await createTaskViaApi(page, workspaceId, project.id, { title: 'Việc của người bị hạ', assigneeUserId: await userIdOf(demoted.page) })
    await createTaskViaApi(page, workspaceId, project.id, { title: 'Việc của người rời', assigneeUserId: await userIdOf(leaver.page) })

    await page.goto(`/workspaces/${workspaceId}/projects/${project.id}`)
    await expect(taskList(page)).toContainText(`Giao cho ${removed.email}`)

    // Cùng một phiên, đi qua trang nhóm để đổi thành viên rồi quay lại: bộ nhớ đệm phải được làm mới.
    await page.goto(`/workspaces/${workspaceId}`)
    await memberRow(page, removed.email).getByRole('button', { name: /Gỡ/ }).click()
    await page.getByRole('button', { name: /Xác nhận/ }).click()
    await expect(memberRow(page, removed.email)).toHaveCount(0)
    await memberRow(page, demoted.email).getByLabel(`Vai trò của ${demoted.email}`).selectOption('viewer')
    await expect(memberRow(page, demoted.email).getByLabel(`Vai trò của ${demoted.email}`)).toHaveValue('viewer')

    await leaver.page.goto(`/workspaces/${workspaceId}`)
    await leaver.page.getByRole('button', { name: 'Rời nhóm' }).click()
    await leaver.page.getByRole('button', { name: /Xác nhận/ }).click()
    await expect(leaver.page).toHaveURL(/\/workspaces$/)

    await page.goto(`/workspaces/${workspaceId}/projects/${project.id}`)
    await expect(taskList(page).getByRole('listitem')).toHaveCount(3)
    await expect(taskList(page)).not.toContainText('Giao cho')
    await expect(taskList(page).getByText(/Chưa giao/)).toHaveCount(3)
  })
})

test.describe('Trạng thái lưu trữ và giao diện', () => {
  test('dự án lưu trữ: việc bên trong chỉ xem và không có form tạo', async ({ page }) => {
    await signUpAndLogin(page, uniqueEmail('chu-du-an-luu-tru'))
    const workspaceId = await createWorkspaceViaApi(page, 'Nhóm dự án lưu trữ')
    const project = await createProjectViaApi(page, workspaceId, 'Dự án sẽ lưu trữ')
    const task = await createTaskViaApi(page, workspaceId, project.id, { title: 'Việc trong dự án' })

    await page.goto(`/workspaces/${workspaceId}/projects/${project.id}`)
    await page.getByRole('button', { name: 'Lưu trữ dự án' }).click()
    await page.getByRole('button', { name: 'Xác nhận lưu trữ' }).click()
    await expect(page.getByRole('button', { name: 'Khôi phục dự án' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Tạo công việc' })).toHaveCount(0)

    await page.goto(`/workspaces/${workspaceId}/tasks/${task.id}`)
    await expect(page.getByText(/Dự án chứa công việc này đã được lưu trữ/)).toBeVisible()
    await expect(page.getByRole('button', { name: 'Lưu thay đổi' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Khôi phục công việc' })).toHaveCount(0)
  })

  test('màn hình hẹp 360px: trang dự án có danh sách việc không bị tràn ngang', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 })
    await signUpAndLogin(page, uniqueEmail('chu-hep-viec'))
    const workspaceId = await createWorkspaceViaApi(page, 'Nhóm màn hình hẹp')
    const project = await createProjectViaApi(page, workspaceId, 'Dự án có tên khá dài để thử xuống dòng')
    await createTaskViaApi(page, workspaceId, project.id, { title: 'Một công việc có tiêu đề rất dài '.repeat(3), dueDate: '2030-01-01' })
    await page.goto(`/workspaces/${workspaceId}/projects/${project.id}`)
    await expect(taskList(page)).toBeVisible()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow).toBeLessThanOrEqual(0)
  })
})
