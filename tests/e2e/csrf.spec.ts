import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { expect, test, type Page, type Response } from '@playwright/test'
import { signUpAndLogin, uniqueEmail } from './support/auth'
import { E2E_WEB_ORIGIN } from './support/env'

// Trang lạ tấn công người đang đăng nhập. Trang tấn công chạy ở cùng máy nhưng KHÁC CỔNG: khác origin nhưng vẫn
// "same-site", nên trình duyệt VẪN gửi cookie phiên (SameSite=Lax không chặn). Chỉ còn lớp phòng thủ của máy chủ.

let attacker: Server
let attackerOrigin: string

test.beforeAll(async () => {
  attacker = createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
    res.end('<!doctype html><title>Trang lạ</title><h1>Trang lạ</h1>')
  })
  await new Promise<void>(resolve => attacker.listen(0, '127.0.0.1', resolve))
  attackerOrigin = `http://127.0.0.1:${(attacker.address() as AddressInfo).port}`
})

test.afterAll(async () => {
  await new Promise(resolve => attacker.close(resolve))
})

async function workspaceNames(page: Page): Promise<string[]> {
  const res = await page.request.get('/api/workspaces?limit=50')
  return ((await res.json()).data as { name: string }[]).map(item => item.name)
}

// Dựng form ẩn trên trang lạ rồi gửi, trả về phản hồi của API (form gửi là điều hướng nên đọc được mã trạng thái).
async function submitForm(page: Page, url: string, enctype: string, field: { name: string; value: string }): Promise<Response> {
  await page.goto(attackerOrigin)
  const waiting = page.waitForResponse(res => res.url().startsWith(url) && res.request().method() === 'POST')
  await page.evaluate(
    ({ url, enctype, field }) => {
      const form = document.createElement('form')
      form.method = 'POST'
      form.action = url
      form.enctype = enctype
      const input = document.createElement('input')
      input.name = field.name
      input.value = field.value
      form.append(input)
      document.body.append(form)
      form.submit()
    },
    { url, enctype, field },
  )
  return waiting
}

test.describe('Tấn công giả mạo yêu cầu từ trang lạ (CSRF)', () => {
  test('form ẩn gửi kèm cookie bị máy chủ từ chối, không tạo nhóm, không đăng xuất được nạn nhân', async ({ page }) => {
    await signUpAndLogin(page, uniqueEmail('nan-nhan-form'))
    const api = `${E2E_WEB_ORIGIN}/api`

    for (const enctype of ['application/x-www-form-urlencoded', 'multipart/form-data', 'text/plain']) {
      const res = await submitForm(page, `${api}/workspaces`, enctype, { name: 'name', value: 'Nhóm của kẻ lạ' })
      // Cookie đã đi theo yêu cầu, chứng tỏ cuộc tấn công là thật; máy chủ vẫn từ chối.
      expect((await res.request().allHeaders()).cookie).toContain('teamboard_session')
      expect(res.status()).toBe(403)
      expect((await res.json()).error.code).toBe('ORIGIN_NOT_ALLOWED')
    }

    const logout = await submitForm(page, `${api}/auth/logout`, 'text/plain', { name: 'x', value: '1' })
    expect(logout.status()).toBe(403)
    await page.waitForLoadState('load')
    await page.waitForURL(/\/api\/auth\/logout$/)

    await page.goto('/workspaces')
    await expect(page).toHaveURL(/\/workspaces$/)
    expect(await workspaceNames(page)).toEqual([])
  })

  test('script trên trang lạ: không đọc được dữ liệu, không gửi được JSON kèm header riêng', async ({ page }) => {
    await signUpAndLogin(page, uniqueEmail('nan-nhan-script'))
    await page.goto(attackerOrigin)

    const result = await page.evaluate(async api => {
      const attempt = (path: string, init: RequestInit) =>
        fetch(`${api}${path}`, { credentials: 'include', ...init }).then(
          response => `đọc được ${response.status}`,
          () => 'bị chặn',
        )
      return {
        readSession: await attempt('/auth/session', {}),
        jsonWrite: await attempt('/workspaces', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-TeamBoard-Client': 'web' },
          body: JSON.stringify({ name: 'Nhóm của kẻ lạ' }),
        }),
      }
    }, `${E2E_WEB_ORIGIN}/api`)

    expect(result).toEqual({ readSession: 'bị chặn', jsonWrite: 'bị chặn' })
    await page.goto('/workspaces')
    expect(await workspaceNames(page)).toEqual([])
  })
})
