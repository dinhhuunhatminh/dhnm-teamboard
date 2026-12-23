import { expect, test, type Browser, type Page } from '@playwright/test'
import { loginViaUi, signUpAndLogin, uniqueEmail } from './support/auth'
import { inviteViaApi, invitationRow, memberRow, workspaceHeader } from './support/invitations'
import { createWorkspaceViaUi, registerViaApi, WORKSPACE_DETAIL_URL } from './support/workspaces'

// Lời mời đi hết một vòng: chủ nhóm tạo link → người được mời mở link (chưa đăng nhập) → đăng nhập hoặc đăng ký →
// nhận lời mời → vào nhóm. Chạy qua trình duyệt thật → frontend → backend → PostgreSQL.

const TOKEN_KEY = 'teamboard.pendingInvitationToken'

async function guestPage(browser: Browser) {
  const context = await browser.newContext()
  return { context, page: await context.newPage() }
}

// Chủ nhóm tạo lời mời BẰNG GIAO DIỆN và đọc link từ ô "Link mời" (link chỉ hiện đúng một lần).
async function createInvitationViaUi(ownerPage: Page, email: string, roleLabel?: string): Promise<string> {
  await ownerPage.getByLabel('Email người được mời').fill(email)
  if (roleLabel) await ownerPage.getByLabel('Vai trò', { exact: true }).selectOption({ label: roleLabel })
  await ownerPage.getByRole('button', { name: 'Tạo lời mời' }).click()
  const link = ownerPage.getByLabel('Link mời')
  await expect(link).toBeVisible()
  return await link.inputValue()
}

async function setupOwnerWithWorkspace(page: Page, label: string, name: string) {
  await signUpAndLogin(page, uniqueEmail(label))
  const workspaceId = await createWorkspaceViaUi(page, name)
  return workspaceId
}

test.describe('Mời và nhận lời mời', () => {
  test('luồng đầy đủ: tạo link bằng giao diện → người được mời chưa đăng nhập → đăng nhập → nhận → vào nhóm', async ({ page, browser }) => {
    await setupOwnerWithWorkspace(page, 'chu-moi', 'Nhóm được mời')
    const inviteeEmail = uniqueEmail('nguoi-duoc-moi')
    const guest = await guestPage(browser)
    await registerViaApi(guest.context.request, inviteeEmail)

    const link = await createInvitationViaUi(page, inviteeEmail, 'Người xem')
    expect(link).toMatch(/\/invitations\/accept#token=[0-9a-f]{64}$/)
    await expect(page.getByText('Đã tạo lời mời cho ' + inviteeEmail)).toBeVisible()
    await expect(invitationRow(page, inviteeEmail)).toContainText('Đang chờ')
    await expect(invitationRow(page, inviteeEmail)).toContainText('Người xem')

    // Người được mời mở link khi chưa đăng nhập: được hướng dẫn, và token biến khỏi thanh địa chỉ ngay.
    await guest.page.goto(link)
    await expect(guest.page.getByRole('heading', { name: 'Bạn được mời vào một nhóm' })).toBeVisible()
    expect(guest.page.url()).not.toContain('token')
    expect(await guest.page.evaluate(key => sessionStorage.getItem(key), TOKEN_KEY)).toMatch(/^[0-9a-f]{64}$/)

    // Đăng nhập xong quay lại ĐÚNG trang nhận lời mời (không về danh sách nhóm), rồi nhận.
    await guest.page.getByRole('link', { name: 'Đăng nhập' }).click()
    await loginViaUi(guest.page, inviteeEmail)
    await expect(guest.page.getByRole('heading', { name: 'Nhận lời mời vào nhóm' })).toBeVisible()
    await expect(guest.page.getByText(inviteeEmail)).toBeVisible()
    await guest.page.getByRole('button', { name: 'Nhận lời mời' }).click()

    await expect(guest.page).toHaveURL(WORKSPACE_DETAIL_URL)
    await expect(guest.page.getByRole('heading', { name: 'Nhóm được mời', level: 1 })).toBeVisible()
    await expect(workspaceHeader(guest.page)).toContainText('Người xem')
    expect(await guest.page.evaluate(key => sessionStorage.getItem(key), TOKEN_KEY)).toBeNull()

    // Chủ nhóm tải lại: người mới có trong danh sách thành viên, lời mời chuyển sang "Đã nhận".
    await page.reload()
    await expect(memberRow(page, inviteeEmail)).toContainText('Người xem')
    await page.getByLabel('Trạng thái', { exact: true }).selectOption('accepted')
    await expect(invitationRow(page, inviteeEmail)).toContainText('Đã nhận')
    await guest.context.close()
  })

  test('người chưa có tài khoản: Đăng ký → đăng nhập → vẫn quay lại nhận lời mời', async ({ page, browser }) => {
    await setupOwnerWithWorkspace(page, 'chu-moi-dang-ky', 'Nhóm cho người mới')
    const newbieEmail = uniqueEmail('nguoi-moi')
    const link = await createInvitationViaUi(page, newbieEmail)

    const guest = await guestPage(browser)
    await guest.page.goto(link)
    await guest.page.getByRole('link', { name: 'Đăng ký' }).click()
    await expect(guest.page).toHaveURL(/\/register$/)
    await guest.page.getByLabel('Email').fill(newbieEmail)
    await guest.page.getByLabel('Mật khẩu (8–128 ký tự)').fill('mat-khau-demo-123')
    await guest.page.getByLabel('Nhập lại mật khẩu').fill('mat-khau-demo-123')
    await guest.page.getByRole('button', { name: 'Tạo tài khoản' }).click()
    await expect(guest.page).toHaveURL(/\/login$/)
    await guest.page.getByLabel('Mật khẩu', { exact: true }).fill('mat-khau-demo-123')
    await guest.page.getByRole('button', { name: 'Đăng nhập', exact: true }).click()

    await expect(guest.page.getByRole('heading', { name: 'Nhận lời mời vào nhóm' })).toBeVisible()
    await guest.page.getByRole('button', { name: 'Nhận lời mời' }).click()
    await expect(guest.page.getByRole('heading', { name: 'Nhóm cho người mới', level: 1 })).toBeVisible()
    await expect(workspaceHeader(guest.page)).toContainText('Thành viên')
    await guest.context.close()
  })

  test('sai tài khoản: bị từ chối bằng thông báo chung, đăng xuất rồi dùng đúng tài khoản thì nhận được', async ({ page, browser }) => {
    await setupOwnerWithWorkspace(page, 'chu-sai-tai-khoan', 'Nhóm nhầm tài khoản')
    const rightEmail = uniqueEmail('dung-nguoi')
    const wrongEmail = uniqueEmail('nham-nguoi')
    const link = await createInvitationViaUi(page, rightEmail)

    const guest = await guestPage(browser)
    await registerViaApi(guest.context.request, rightEmail)
    await registerViaApi(guest.context.request, wrongEmail)
    await guest.page.goto(link)
    await guest.page.getByRole('link', { name: 'Đăng nhập' }).click()
    await loginViaUi(guest.page, wrongEmail)
    await guest.page.getByRole('button', { name: 'Nhận lời mời' }).click()

    const alert = guest.page.getByRole('alert')
    await expect(alert).toContainText('tài khoản khác với tài khoản được mời')
    // Thông báo không tiết lộ email nào được mời.
    await expect(alert).not.toContainText(rightEmail)
    await expect(guest.page.getByText('Nhóm nhầm tài khoản')).toHaveCount(0)

    await guest.page.getByRole('button', { name: 'Đăng xuất để dùng tài khoản khác' }).click()
    await expect(guest.page.getByRole('heading', { name: 'Bạn được mời vào một nhóm' })).toBeVisible()
    await guest.page.getByRole('link', { name: 'Đăng nhập' }).click()
    await loginViaUi(guest.page, rightEmail)
    await guest.page.getByRole('button', { name: 'Nhận lời mời' }).click()
    await expect(guest.page.getByRole('heading', { name: 'Nhóm nhầm tài khoản', level: 1 })).toBeVisible()
    await guest.context.close()
  })

  test('thu hồi: link thu hồi rồi không còn dùng được và người đó không vào được nhóm', async ({ page, browser }) => {
    const workspaceId = await setupOwnerWithWorkspace(page, 'chu-thu-hoi', 'Nhóm thu hồi')
    const inviteeEmail = uniqueEmail('bi-thu-hoi')
    const guest = await guestPage(browser)
    await signUpAndLogin(guest.page, inviteeEmail)
    const link = await createInvitationViaUi(page, inviteeEmail)

    await invitationRow(page, inviteeEmail).getByRole('button', { name: /Thu hồi/ }).click()
    await expect(invitationRow(page, inviteeEmail)).toHaveCount(0)
    await page.getByLabel('Trạng thái', { exact: true }).selectOption('revoked')
    await expect(invitationRow(page, inviteeEmail)).toContainText('Đã thu hồi')

    await guest.page.goto(link)
    await guest.page.getByRole('button', { name: 'Nhận lời mời' }).click()
    await expect(guest.page.getByRole('alert')).toContainText('Lời mời không dùng được')
    await guest.page.goto(`/workspaces/${workspaceId}`)
    await expect(guest.page.getByText('Không tìm thấy nhóm')).toBeVisible()
    await guest.context.close()
  })

  test('mời lại: link cũ hết tác dụng, link mới dùng được', async ({ page, browser }) => {
    const workspaceId = await setupOwnerWithWorkspace(page, 'chu-moi-lai', 'Nhóm mời lại')
    const inviteeEmail = uniqueEmail('duoc-moi-lai')
    const guest = await guestPage(browser)
    await signUpAndLogin(guest.page, inviteeEmail)

    const oldLink = await inviteViaApi(page, workspaceId, inviteeEmail, 'member')
    const newLink = await inviteViaApi(page, workspaceId, inviteeEmail, 'admin')
    expect(newLink).not.toBe(oldLink)

    await guest.page.goto(oldLink)
    await guest.page.getByRole('button', { name: 'Nhận lời mời' }).click()
    await expect(guest.page.getByRole('alert')).toContainText('Lời mời không dùng được')

    await guest.page.goto(newLink)
    await guest.page.getByRole('button', { name: 'Nhận lời mời' }).click()
    await expect(guest.page).toHaveURL(WORKSPACE_DETAIL_URL)
    await expect(workspaceHeader(guest.page)).toContainText('Quản trị viên')
    await guest.context.close()
  })

  test('dùng lại link đã nhận: bị từ chối, không tạo thêm gì', async ({ page, browser }) => {
    const workspaceId = await setupOwnerWithWorkspace(page, 'chu-dung-lai', 'Nhóm dùng lại link')
    const inviteeEmail = uniqueEmail('dung-lai')
    const guest = await guestPage(browser)
    await signUpAndLogin(guest.page, inviteeEmail)
    const link = await inviteViaApi(page, workspaceId, inviteeEmail, 'member')

    await guest.page.goto(link)
    await guest.page.getByRole('button', { name: 'Nhận lời mời' }).click()
    await expect(guest.page).toHaveURL(WORKSPACE_DETAIL_URL)

    await guest.page.goto(link)
    await guest.page.getByRole('button', { name: 'Nhận lời mời' }).click()
    await expect(guest.page.getByRole('alert')).toContainText('Lời mời không dùng được')
    await guest.context.close()
  })

  test('link rác hoặc thiếu token: báo không có lời mời, không gọi API nhận', async ({ page }) => {
    await signUpAndLogin(page, uniqueEmail('link-rac'))
    let acceptCalls = 0
    page.on('request', request => {
      if (request.url().endsWith('/api/invitations/accept')) acceptCalls += 1
    })

    await page.goto('/invitations/accept#token=khong-phai-token')
    await expect(page.getByRole('heading', { name: 'Không có lời mời để nhận' })).toBeVisible()
    await page.goto('/invitations/accept')
    await expect(page.getByRole('heading', { name: 'Không có lời mời để nhận' })).toBeVisible()
    expect(acceptCalls).toBe(0)
  })
})

test.describe('Quyền mời theo vai trò', () => {
  test('admin chỉ mời được Thành viên và Người xem; member và viewer không có mục Lời mời', async ({ page, browser }) => {
    const workspaceId = await setupOwnerWithWorkspace(page, 'chu-quyen-moi', 'Nhóm quyền mời')
    const admin = await guestPage(browser)
    const member = await guestPage(browser)
    const adminEmail = uniqueEmail('quan-tri')
    const memberEmail = uniqueEmail('thanh-vien')
    await signUpAndLogin(admin.page, adminEmail)
    await signUpAndLogin(member.page, memberEmail)

    for (const [who, email, role] of [
      [admin.page, adminEmail, 'admin'],
      [member.page, memberEmail, 'member'],
    ] as const) {
      const link = await inviteViaApi(page, workspaceId, email, role)
      await who.goto(link)
      await who.getByRole('button', { name: 'Nhận lời mời' }).click()
      await expect(who).toHaveURL(WORKSPACE_DETAIL_URL)
    }

    const options = await admin.page.getByLabel('Vai trò', { exact: true }).locator('option').allTextContents()
    expect(options).toEqual(['Thành viên', 'Người xem'])
    await expect(member.page.getByRole('heading', { name: 'Lời mời' })).toHaveCount(0)

    // Dù giao diện ẩn mục, member gọi thẳng API xem danh sách lời mời vẫn bị server từ chối.
    const forced = await member.page.request.get(`/api/workspaces/${workspaceId}/invitations`)
    expect(forced.status()).toBe(403)
    await admin.context.close()
    await member.context.close()
  })
})

test.describe('Bảo vệ token', () => {
  test('token không nằm trong URL sau khi trang nạp, và không gửi lên máy chủ khi chưa bấm nhận', async ({ page, browser }) => {
    const workspaceId = await setupOwnerWithWorkspace(page, 'chu-bao-ve-token', 'Nhóm bảo vệ token')
    const inviteeEmail = uniqueEmail('giu-token')
    const link = await inviteViaApi(page, workspaceId, inviteeEmail, 'member')
    const token = link.split('#token=')[1]!

    const guest = await guestPage(browser)
    const requested: string[] = []
    guest.page.on('request', request => requested.push(`${request.url()} ${request.postData() ?? ''}`))
    await guest.page.goto(link)
    await expect(guest.page.getByRole('heading', { name: 'Bạn được mời vào một nhóm' })).toBeVisible()

    expect(guest.page.url()).not.toContain(token)
    expect(requested.some(item => item.includes(token))).toBe(false)
    await guest.context.close()
  })
})
