// Kiểm nhanh một bản đã triển khai bằng trình duyệt thật. Tạo tài khoản và dữ liệu giả, chỉ chạy trên bản thử.
//   node deploy/prod/smoke.mjs https://localhost:8443
import assert from 'node:assert/strict'
import { chromium, expect } from '@playwright/test'

const base = process.argv[2] ?? 'https://localhost:8443'
const email = `smoke-${Date.now()}@teamboard.test`
const password = 'mat-khau-kiem-thu-123'
const browser = await chromium.launch()
// Chứng chỉ của localhost/IP nội bộ do Caddy tự ký.
const context = await browser.newContext({ baseURL: base, ignoreHTTPSErrors: true })
const page = await context.newPage()
const problems = []
page.on('console', message => /Content Security Policy/i.test(message.text()) && problems.push(message.text()))
page.on('pageerror', error => problems.push(error.message))

try {
  await page.goto('/register')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Mật khẩu (8–128 ký tự)').fill(password)
  await page.getByLabel('Nhập lại mật khẩu').fill(password)
  await page.getByRole('button', { name: 'Tạo tài khoản' }).click()
  await expect(page).toHaveURL(/\/login$/)
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Mật khẩu', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click()
  await expect(page).toHaveURL(/\/workspaces$/)
  console.log('ok đăng ký, đăng nhập')

  const [cookie] = await context.cookies()
  assert.equal(cookie.name, '__Host-teamboard_session')
  assert.ok(cookie.secure && cookie.httpOnly)
  console.log('ok cookie __Host-, Secure, HttpOnly')

  const session = await (await page.request.get('/api/auth/session')).json()
  const headers = { Origin: new URL(base).origin, 'X-TeamBoard-Client': 'web', 'X-CSRF-Token': session.data.csrfToken }
  const post = async (path, data) => {
    const res = await page.request.post(path, { headers, data })
    assert.equal(res.status(), 201, `${path} → ${res.status()}`)
    return (await res.json()).data
  }
  const workspace = await post('/api/workspaces', { name: 'Nhóm kiểm triển khai' })
  const project = await post(`/api/workspaces/${workspace.id}/projects`, { name: 'Dự án kiểm' })
  const task = await post(`/api/workspaces/${workspace.id}/projects/${project.id}/tasks`, { title: 'Việc kiểm' })

  // Mở thẳng đường dẫn sâu: Caddy phải trả index.html.
  await page.goto(`/workspaces/${workspace.id}/tasks/${task.id}`)
  await expect(page.getByRole('heading', { level: 1, name: 'Việc kiểm' })).toBeVisible()
  await page.getByLabel('Thêm tệp đính kèm').setInputFiles({ name: 'kiem.txt', mimeType: 'text/plain', buffer: Buffer.from('nội dung kiểm') })
  const link = page.getByRole('link', { name: 'kiem.txt' })
  await expect(link).toBeVisible()
  const download = await page.request.get(await link.getAttribute('href'))
  assert.equal(await download.text(), 'nội dung kiểm')
  assert.match(download.headers()['content-security-policy'], /sandbox/)
  console.log('ok đường dẫn sâu, tải tệp lên và xuống')

  const foreign = await page.request.post('/api/workspaces', { headers: { ...headers, Origin: 'https://evil.example' }, data: { name: 'x' } })
  assert.equal(foreign.status(), 403)
  assert.equal((await page.request.get('/api/khong-co')).status(), 404)
  assert.equal((await page.request.get('/assets/khong-co.js')).status(), 404)
  console.log('ok Origin lạ 403, đường dẫn không tồn tại 404')

  assert.deepEqual(problems, [])
  console.log('ok không có lỗi CSP hay lỗi trang')
} finally {
  await browser.close()
}
