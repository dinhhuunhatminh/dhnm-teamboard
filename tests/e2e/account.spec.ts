import { expect, test, type Browser } from '@playwright/test'
import { loginViaUi, PASSWORD, signUpAndLogin, uniqueEmail } from './support/auth'

// Trang Tài khoản qua trình duyệt thật: đổi mật khẩu, thiết bị khác bị đăng xuất, đăng xuất mọi thiết bị.

const NEW_PASSWORD = 'mat-khau-moi-456'

async function secondDevice(browser: Browser, email: string, password = PASSWORD) {
  const context = await browser.newContext()
  const page = await context.newPage()
  await page.goto('/login')
  await loginViaUi(page, email, password)
  await expect(page).toHaveURL(/\/workspaces$/)
  return { context, page }
}

async function fillChange(page: import('@playwright/test').Page, current: string, next: string) {
  await page.getByLabel('Mật khẩu hiện tại').fill(current)
  await page.getByLabel('Mật khẩu mới', { exact: true }).fill(next)
  await page.getByLabel('Nhập lại mật khẩu mới').fill(next)
  await page.getByRole('button', { name: 'Đổi mật khẩu' }).click()
}

test.describe('Tài khoản', () => {
  test('đổi mật khẩu: máy này vẫn đăng nhập, máy khác bị đăng xuất, mật khẩu cũ hết dùng được', async ({ page, browser }) => {
    const email = uniqueEmail('doi-mat-khau')
    await signUpAndLogin(page, email)
    const other = await secondDevice(browser, email)

    await page.goto('/account')
    await fillChange(page, PASSWORD, NEW_PASSWORD)
    await expect(page.getByRole('status')).toContainText('Đã đổi mật khẩu')

    // Máy này vẫn đăng nhập (tải lại trang vẫn ở trang Tài khoản).
    await page.reload()
    await expect(page.getByRole('heading', { level: 1, name: 'Tài khoản' })).toBeVisible()

    // Máy kia mất phiên: tải lại bị đưa về đăng nhập.
    await other.page.goto('/workspaces')
    await expect(other.page).toHaveURL(/\/login/)
    await other.context.close()

    // Mật khẩu cũ bị từ chối, mật khẩu mới dùng được.
    const fresh = await browser.newContext()
    const freshPage = await fresh.newPage()
    await freshPage.goto('/login')
    await loginViaUi(freshPage, email, PASSWORD)
    await expect(freshPage).toHaveURL(/\/login/)
    await loginViaUi(freshPage, email, NEW_PASSWORD)
    await expect(freshPage).toHaveURL(/\/workspaces$/)
    await fresh.close()
  })

  test('sai mật khẩu hiện tại: báo ở đúng ô, mật khẩu không đổi', async ({ page, browser }) => {
    const email = uniqueEmail('sai-mat-khau-cu')
    await signUpAndLogin(page, email)
    await page.goto('/account')
    await fillChange(page, 'khong-phai-mat-khau', NEW_PASSWORD)
    await expect(page.getByText('Mật khẩu hiện tại không đúng.')).toBeVisible()
    await expect(page.getByRole('status')).toHaveCount(0)

    const fresh = await browser.newContext()
    const freshPage = await fresh.newPage()
    await freshPage.goto('/login')
    await loginViaUi(freshPage, email, PASSWORD)
    await expect(freshPage).toHaveURL(/\/workspaces$/)
    await fresh.close()
  })

  test('đăng xuất khỏi mọi thiết bị: cả máy này và máy khác về trang đăng nhập', async ({ page, browser }) => {
    const email = uniqueEmail('dang-xuat-het')
    await signUpAndLogin(page, email)
    const other = await secondDevice(browser, email)

    await page.goto('/account')
    await page.getByRole('button', { name: 'Đăng xuất khỏi mọi thiết bị' }).click()
    await page.getByRole('button', { name: 'Xác nhận đăng xuất tất cả' }).click()
    await expect(page).toHaveURL(/\/login/)

    await other.page.goto('/workspaces')
    await expect(other.page).toHaveURL(/\/login/)
    await other.context.close()
  })
})
