import { expect, type Page } from '@playwright/test'

export const PASSWORD = 'mat-khau-demo-123'

let counter = 0

// Email duy nhất cho mỗi lần gọi: các test dùng chung một database nên không được trùng nhau.
// Miền .test là tên miền dành riêng cho thử nghiệm, không gửi thư thật.
export function uniqueEmail(label: string): string {
  counter += 1
  return `${label}-${Date.now()}-${counter}@e2e.test`
}

export async function registerViaUi(page: Page, email: string, password = PASSWORD) {
  await page.goto('/register')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Mật khẩu (8–128 ký tự)').fill(password)
  await page.getByLabel('Nhập lại mật khẩu').fill(password)
  await page.getByRole('button', { name: 'Tạo tài khoản' }).click()
  await expect(page).toHaveURL(/\/login$/)
}

export async function loginViaUi(page: Page, email: string, password = PASSWORD) {
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Mật khẩu', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click()
}

// Tạo tài khoản và đăng nhập xong, dừng ở trang workspace.
export async function signUpAndLogin(page: Page, email: string) {
  await registerViaUi(page, email)
  await loginViaUi(page, email)
  await expect(page).toHaveURL(/\/workspaces$/)
}
