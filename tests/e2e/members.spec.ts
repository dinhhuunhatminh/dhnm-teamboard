import { expect, test, type Page } from '@playwright/test'
import { signUpAndLogin, uniqueEmail } from './support/auth'
import { joinWorkspace, memberRow, workspaceHeader } from './support/invitations'
import { createWorkspaceViaUi, WORKSPACE_DETAIL_URL } from './support/workspaces'
import { E2E_WEB_ORIGIN } from './support/env'

// Thành viên, đổi vai trò, gỡ, rời nhóm và chuyển quyền sở hữu qua trình duyệt thật → frontend → backend → PostgreSQL.
// Người dùng được đưa vào nhóm bằng luồng mời thật (support/invitations.ts), không chèn quyền thẳng vào database.

async function newUser(browser: import('@playwright/test').Browser, label: string) {
  const context = await browser.newContext()
  const page = await context.newPage()
  const email = uniqueEmail(label)
  await signUpAndLogin(page, email)
  return { context, page, email }
}

async function csrfOf(page: Page): Promise<string> {
  return (await (await page.request.get('/api/auth/session')).json()).data.csrfToken as string
}

test.describe('Danh sách thành viên', () => {
  test('owner đổi vai trò và gỡ thành viên; người bị đổi/gỡ thấy kết quả ngay khi tải lại', async ({ page, browser }) => {
    await signUpAndLogin(page, uniqueEmail('chu-thanh-vien'))
    const workspaceId = await createWorkspaceViaUi(page, 'Nhóm quản lý thành viên')
    const lan = await newUser(browser, 'lan')
    await joinWorkspace(page, workspaceId, lan.page, lan.email, 'member')
    await expect(workspaceHeader(lan.page)).toContainText('Thành viên')
    await expect(lan.page.getByRole('heading', { name: 'Đổi tên nhóm' })).toHaveCount(0)

    // Owner thấy cả hai người; đổi Lan lên Quản trị viên bằng ô chọn vai trò.
    await page.goto(`/workspaces/${workspaceId}`)
    await expect(memberRow(page, lan.email)).toBeVisible()
    await memberRow(page, lan.email).getByLabel(`Vai trò của ${lan.email}`).selectOption('admin')
    await expect(memberRow(page, lan.email).getByLabel(`Vai trò của ${lan.email}`)).toHaveValue('admin')

    // Lan tải lại: nhãn đổi thành Quản trị viên và có thêm quyền đổi tên (nhưng chưa có quyền lưu trữ).
    await lan.page.reload()
    await expect(workspaceHeader(lan.page)).toContainText('Quản trị viên')
    await expect(lan.page.getByRole('heading', { name: 'Đổi tên nhóm' })).toBeVisible()
    await expect(lan.page.getByRole('button', { name: 'Lưu trữ nhóm' })).toHaveCount(0)

    // Gỡ Lan: cần xác nhận; sau đó Lan không còn truy cập được nhóm.
    await memberRow(page, lan.email).getByRole('button', { name: /Gỡ/ }).click()
    await expect(page.getByText(`Gỡ ${lan.email} khỏi nhóm?`)).toBeVisible()
    await page.getByRole('button', { name: 'Xác nhận gỡ' }).click()
    await expect(memberRow(page, lan.email)).toHaveCount(0)

    await lan.page.reload()
    await expect(lan.page.getByText('Không tìm thấy nhóm')).toBeVisible()
    await lan.context.close()
  })

  test('member tự rời nhóm: về danh sách nhóm, nhóm biến mất; owner thấy họ đã đi và không có nút Rời nhóm', async ({ page, browser }) => {
    await signUpAndLogin(page, uniqueEmail('chu-roi-nhom'))
    const workspaceId = await createWorkspaceViaUi(page, 'Nhóm có người rời')
    const binh = await newUser(browser, 'binh')
    await joinWorkspace(page, workspaceId, binh.page, binh.email, 'member')

    await binh.page.getByRole('button', { name: 'Rời nhóm' }).click()
    await expect(binh.page.getByText('Rời nhóm “Nhóm có người rời”?')).toBeVisible()
    await binh.page.getByRole('button', { name: 'Xác nhận rời nhóm' }).click()

    await expect(binh.page).toHaveURL(/\/workspaces$/)
    await expect(binh.page.getByText('Bạn chưa có nhóm nào')).toBeVisible()

    await page.goto(`/workspaces/${workspaceId}`)
    await expect(memberRow(page, binh.email)).toHaveCount(0)
    // Owner không rời được: không có nút, phải chuyển quyền sở hữu trước.
    await expect(page.getByRole('button', { name: 'Rời nhóm' })).toHaveCount(0)
    await binh.context.close()
  })

  test('chuyển quyền sở hữu: owner cũ thành quản trị viên, người nhận thành chủ sở hữu và có quyền lưu trữ', async ({ page, browser }) => {
    await signUpAndLogin(page, uniqueEmail('chu-chuyen-quyen'))
    const workspaceId = await createWorkspaceViaUi(page, 'Nhóm đổi chủ')
    const quan = await newUser(browser, 'quan')
    await joinWorkspace(page, workspaceId, quan.page, quan.email, 'admin')

    await page.goto(`/workspaces/${workspaceId}`)
    await memberRow(page, quan.email).getByRole('button', { name: /Chuyển quyền sở hữu/ }).click()
    await expect(page.getByText(/bạn trở thành quản trị viên/)).toBeVisible()
    await page.getByRole('button', { name: 'Xác nhận chuyển' }).click()

    // Owner cũ: mất ngay nút Lưu trữ nhóm, nhãn đổi thành Quản trị viên, và giờ có nút Rời nhóm.
    await expect(workspaceHeader(page)).toContainText('Quản trị viên')
    await expect(page.getByRole('button', { name: 'Lưu trữ nhóm' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Rời nhóm' })).toBeVisible()
    await expect(memberRow(page, quan.email)).toContainText('Chủ sở hữu')

    // Người nhận: tải lại thì là Chủ sở hữu, có Lưu trữ nhóm, không còn nút Rời nhóm.
    await quan.page.reload()
    await expect(workspaceHeader(quan.page)).toContainText('Chủ sở hữu')
    await expect(quan.page.getByRole('button', { name: 'Lưu trữ nhóm' })).toBeVisible()
    await expect(quan.page.getByRole('button', { name: 'Rời nhóm' })).toHaveCount(0)
    await quan.context.close()
  })

  test('admin không quản lý được admin khác; viewer không thấy điều khiển quản lý; backend vẫn từ chối khi gọi thẳng API', async ({ page, browser }) => {
    await signUpAndLogin(page, uniqueEmail('chu-quyen-han'))
    const workspaceId = await createWorkspaceViaUi(page, 'Nhóm phân quyền')
    const quan = await newUser(browser, 'quan')
    const quan2 = await newUser(browser, 'quan-hai')
    const cuong = await newUser(browser, 'cuong')
    await joinWorkspace(page, workspaceId, quan.page, quan.email, 'admin')
    await joinWorkspace(page, workspaceId, quan2.page, quan2.email, 'admin')
    await joinWorkspace(page, workspaceId, cuong.page, cuong.email, 'viewer')

    // Admin: thấy ô chọn vai trò cho viewer nhưng không có điều khiển nào trên dòng của admin khác.
    await quan.page.reload()
    await expect(memberRow(quan.page, cuong.email).getByLabel(`Vai trò của ${cuong.email}`)).toBeVisible()
    await expect(memberRow(quan.page, quan2.email).getByRole('button')).toHaveCount(0)
    await expect(memberRow(quan.page, quan2.email).getByRole('combobox')).toHaveCount(0)

    // Viewer: danh sách chỉ để xem.
    await cuong.page.reload()
    await expect(memberRow(cuong.page, quan.email)).toBeVisible()
    await expect(cuong.page.getByRole('list', { name: 'Danh sách thành viên' }).getByRole('button')).toHaveCount(0)

    // Giao diện ẩn nút nhưng quyền thật ở server: admin cố gỡ admin khác và viewer cố đổi vai trò đều bị 403.
    const headers = async (who: Page) => ({
      Origin: E2E_WEB_ORIGIN,
      'X-TeamBoard-Client': 'web',
      'X-CSRF-Token': await csrfOf(who),
    })
    const quan2Id = await (async () => {
      const list = await quan.page.request.get(`/api/workspaces/${workspaceId}/members`)
      const found = (await list.json()).data.find((item: { user: { email: string } }) => item.user.email === quan2.email)
      return found.user.id as string
    })()
    const removeAdmin = await quan.page.request.delete(`/api/workspaces/${workspaceId}/members/${quan2Id}`, {
      headers: await headers(quan.page),
      data: {},
    })
    expect(removeAdmin.status()).toBe(403)
    const viewerChange = await cuong.page.request.patch(`/api/workspaces/${workspaceId}/members/${quan2Id}/role`, {
      headers: await headers(cuong.page),
      data: { role: 'viewer' },
    })
    expect(viewerChange.status()).toBe(403)

    for (const user of [quan, quan2, cuong]) await user.context.close()
  })
})

test.describe('Bố cục trên màn hình hẹp', () => {
  test.use({ viewport: { width: 360, height: 740 } })

  test('trang nhóm có thành viên và lời mời không tràn ngang ở 360px', async ({ page, browser }) => {
    await signUpAndLogin(page, uniqueEmail('chu-man-hinh-hep'))
    const workspaceId = await createWorkspaceViaUi(page, 'Nhóm có tên khá dài để thử xem phần thành viên có bị tràn ngang hay không')
    const lan = await newUser(browser, 'lan-co-email-kha-dai-de-thu-xem-co-bi-tran-khong')
    await joinWorkspace(page, workspaceId, lan.page, lan.email, 'member')

    await page.goto(`/workspaces/${workspaceId}`)
    await expect(memberRow(page, lan.email)).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Lời mời' })).toBeVisible()
    await page.getByRole('button', { name: new RegExp('Chuyển quyền sở hữu') }).first().click()

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow).toBeLessThanOrEqual(0)
    await expect(page).toHaveURL(WORKSPACE_DETAIL_URL)
    await lan.context.close()
  })
})
