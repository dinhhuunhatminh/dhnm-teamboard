import { expect, test } from '@playwright/test'
import { loginViaUi, PASSWORD, registerViaUi, signUpAndLogin, uniqueEmail } from './support/auth'

// Luồng xác thực chạy qua trình duyệt thật → frontend → backend → PostgreSQL (database teamboard_e2e_test).
// Mỗi test tự tạo email riêng nên không phụ thuộc thứ tự chạy.

test.describe('Truy cập khi chưa đăng nhập', () => {
  test('trang riêng tư chuyển về đăng nhập', async ({ page }) => {
    await page.goto('/workspaces')
    await expect(page).toHaveURL(/\/login$/)
    await expect(page.getByRole('heading', { name: 'Đăng nhập' })).toBeVisible()
  })

  test('địa chỉ không tồn tại hiện trang 404', async ({ page }) => {
    await page.goto('/khong-co-trang-nay')
    await expect(page.getByRole('heading', { name: /không tìm thấy/i })).toBeVisible()
  })
})

test.describe('Đăng ký', () => {
  test('đăng ký thành công rồi sang đăng nhập với email điền sẵn', async ({ page }) => {
    const email = uniqueEmail('dang-ky')
    await registerViaUi(page, email)

    await expect(page.getByRole('status')).toContainText('Tạo tài khoản thành công')
    await expect(page.getByLabel('Email')).toHaveValue(email)
  })

  test('báo lỗi từng ô khi nhập sai, không gửi lên server', async ({ page }) => {
    await page.goto('/register')
    await page.getByLabel('Email').fill('khong-phai-email')
    await page.getByLabel('Mật khẩu (8–128 ký tự)').fill('ngan')
    await page.getByLabel('Nhập lại mật khẩu').fill('khac')

    // Nếu form có gửi request thì test này thất bại: lỗi phải được chặn ngay ở trình duyệt.
    let sentRegister = false
    page.on('request', request => {
      if (request.url().includes('/api/auth/register')) sentRegister = true
    })

    await page.getByRole('button', { name: 'Tạo tài khoản' }).click()

    await expect(page.getByText('Email không đúng định dạng.')).toBeVisible()
    await expect(page.getByText('Mật khẩu cần ít nhất 8 ký tự.')).toBeVisible()
    await expect(page.getByText('Mật khẩu nhập lại không khớp.')).toBeVisible()
    await expect(page).toHaveURL(/\/register$/)
    expect(sentRegister).toBe(false)
  })

  test('email đã tồn tại bị từ chối ngay trên ô email', async ({ page }) => {
    const email = uniqueEmail('trung')
    await registerViaUi(page, email)

    // Đăng ký lần hai với cùng email: điền form thủ công vì registerViaUi chờ chuyển trang thành công.
    await page.goto('/register')
    await page.getByLabel('Email').fill(email)
    await page.getByLabel('Mật khẩu (8–128 ký tự)').fill(PASSWORD)
    await page.getByLabel('Nhập lại mật khẩu').fill(PASSWORD)
    await page.getByRole('button', { name: 'Tạo tài khoản' }).click()

    await expect(page).toHaveURL(/\/register$/)
    await expect(page.getByText('Email này đã được đăng ký.')).toBeVisible()
    // Nội dung form được giữ nguyên để người dùng sửa lại.
    await expect(page.getByLabel('Email')).toHaveValue(email)
  })
})

test.describe('Đăng nhập và phiên', () => {
  test('đăng nhập đúng thì vào trang workspace và thấy email của mình', async ({ page }) => {
    const email = uniqueEmail('dang-nhap')
    await signUpAndLogin(page, email)

    await expect(page.getByRole('heading', { name: 'Workspace của tôi' })).toBeVisible()
    await expect(page.getByRole('navigation', { name: 'Tài khoản' })).toContainText(email)
  })

  test('sai mật khẩu hiện thông báo chung, không lộ email có tồn tại hay không', async ({ page }) => {
    const email = uniqueEmail('sai-mk')
    await registerViaUi(page, email)

    await loginViaUi(page, email, 'mat-khau-sai-123')
    await expect(page.getByRole('alert')).toHaveText('Email hoặc mật khẩu không đúng.')
    await expect(page).toHaveURL(/\/login$/)

    // Email chưa từng đăng ký cho đúng cùng một thông báo.
    await page.getByLabel('Email').fill(uniqueEmail('chua-co'))
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click()
    await expect(page.getByRole('alert')).toHaveText('Email hoặc mật khẩu không đúng.')
  })

  test('tải lại trang vẫn đăng nhập (phiên nằm ở cookie)', async ({ page }) => {
    await signUpAndLogin(page, uniqueEmail('tai-lai'))

    await page.reload()
    await expect(page).toHaveURL(/\/workspaces$/)
    await expect(page.getByRole('heading', { name: 'Workspace của tôi' })).toBeVisible()
  })

  test('đã đăng nhập mà vào /login thì được đưa về workspace', async ({ page }) => {
    await signUpAndLogin(page, uniqueEmail('khach-only'))

    await page.goto('/login')
    await expect(page).toHaveURL(/\/workspaces$/)
  })

  test('đăng nhập xong quay lại đúng trang đang định vào', async ({ page }) => {
    const email = uniqueEmail('quay-lai')
    await registerViaUi(page, email)
    // Đăng xuất không cần: chưa có phiên. Vào thẳng trang riêng tư khác để bị chuyển hướng kèm đường quay lại.
    await page.goto('/dev/ui-states')
    await expect(page).toHaveURL(/\/login$/)

    await loginViaUi(page, email)
    await expect(page).toHaveURL(/\/dev\/ui-states$/)
  })
})

test.describe('Đăng xuất', () => {
  test('đăng xuất xong không vào lại được trang riêng tư', async ({ page }) => {
    await signUpAndLogin(page, uniqueEmail('dang-xuat'))

    await page.getByRole('button', { name: 'Đăng xuất' }).click()
    await expect(page).toHaveURL(/\/login$/)

    await page.goto('/workspaces')
    await expect(page).toHaveURL(/\/login$/)
  })

  test('đăng xuất ở một tab thì tab kia cũng bị đưa về đăng nhập', async ({ context }) => {
    const first = await context.newPage()
    await signUpAndLogin(first, uniqueEmail('hai-tab'))

    const second = await context.newPage()
    await second.goto('/workspaces')
    await expect(second.getByRole('heading', { name: 'Workspace của tôi' })).toBeVisible()

    await first.getByRole('button', { name: 'Đăng xuất' }).click()
    await expect(first).toHaveURL(/\/login$/)
    await expect(second).toHaveURL(/\/login$/)
  })
})

test.describe('Bố cục trên màn hình hẹp', () => {
  test.use({ viewport: { width: 360, height: 740 } })

  test('form đăng nhập không tràn ngang ở 360px', async ({ page }) => {
    await page.goto('/login')
    await expect(page.getByRole('button', { name: 'Đăng nhập', exact: true })).toBeVisible()

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )
    expect(overflow).toBeLessThanOrEqual(0)
  })
})
