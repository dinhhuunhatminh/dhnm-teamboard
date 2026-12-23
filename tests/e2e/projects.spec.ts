import { expect, test, type Browser } from '@playwright/test'
import { loginViaUi, signUpAndLogin, uniqueEmail } from './support/auth'
import { joinWorkspace } from './support/invitations'
import { createProjectViaApi, createProjectViaUi, projectList, PROJECT_DETAIL_URL, writeHeaders } from './support/projects'
import { createWorkspaceViaUi, registerViaApi } from './support/workspaces'

// Dự án qua trình duyệt thật → frontend → backend → PostgreSQL. Người dùng được đưa vào nhóm bằng luồng mời thật.

async function newUser(browser: Browser, label: string) {
  const context = await browser.newContext()
  const page = await context.newPage()
  const email = uniqueEmail(label)
  await signUpAndLogin(page, email)
  return { context, page, email }
}

test.describe('Tạo, xem, sửa, lưu trữ, khôi phục', () => {
  test('owner tạo dự án trên giao diện, mở chi tiết, sửa, lưu trữ rồi khôi phục; dữ liệu giữ nguyên sau khi tải lại', async ({ page }) => {
    await signUpAndLogin(page, uniqueEmail('chu-du-an'))
    const workspaceId = await createWorkspaceViaUi(page, 'Nhóm có dự án')
    await expect(page.getByText('Chưa có dự án nào')).toBeVisible()

    await createProjectViaUi(page, '  Chiến dịch mùa xuân  ', 'Kế hoạch quý 2')
    await expect(projectList(page).getByRole('link', { name: 'Chiến dịch mùa xuân' })).toBeVisible()
    await expect(page.getByLabel('Tên dự án').first()).toHaveValue('')

    // Mở chi tiết, sửa tên và mô tả.
    await projectList(page).getByRole('link', { name: 'Chiến dịch mùa xuân' }).click()
    await expect(page).toHaveURL(PROJECT_DETAIL_URL)
    await expect(page.getByRole('heading', { level: 1, name: 'Chiến dịch mùa xuân' })).toBeVisible()
    await page.getByLabel('Tên dự án').fill('Chiến dịch mùa hè')
    await page.getByLabel('Mô tả', { exact: true }).fill('Kế hoạch quý 3')
    await page.getByRole('button', { name: 'Lưu thay đổi' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Chiến dịch mùa hè' })).toBeVisible()

    await page.reload()
    await expect(page.getByRole('heading', { level: 1, name: 'Chiến dịch mùa hè' })).toBeVisible()
    await expect(page.getByText('Kế hoạch quý 3')).toBeVisible()

    // Lưu trữ: cần xác nhận; xong thì có nhãn, không còn form sửa.
    await page.getByRole('button', { name: 'Lưu trữ dự án' }).click()
    await page.getByRole('button', { name: 'Xác nhận lưu trữ' }).click()
    await expect(page.getByRole('button', { name: 'Khôi phục dự án' })).toBeVisible()
    await expect(page.getByText('Đã lưu trữ', { exact: true }).and(page.locator('span'))).toBeVisible()
    await expect(page.getByRole('button', { name: 'Lưu thay đổi' })).toHaveCount(0)

    // Danh sách mặc định không hiện dự án đã lưu trữ; chọn "Đã lưu trữ" thì thấy.
    await page.goto(`/workspaces/${workspaceId}`)
    await expect(page.getByText('Chưa có dự án nào')).toBeVisible()
    await page.getByLabel('Trạng thái dự án').selectOption('archived')
    await expect(projectList(page).getByRole('link', { name: 'Chiến dịch mùa hè' })).toBeVisible()

    // Khôi phục: quay về danh sách hoạt động.
    await projectList(page).getByRole('link', { name: 'Chiến dịch mùa hè' }).click()
    await page.getByRole('button', { name: 'Khôi phục dự án' }).click()
    await expect(page.getByRole('button', { name: 'Lưu thay đổi' })).toBeVisible()
    await page.goto(`/workspaces/${workspaceId}`)
    await expect(projectList(page).getByRole('link', { name: 'Chiến dịch mùa hè' })).toBeVisible()
  })

  test('tên rỗng hoặc quá dài bị chặn ngay trên form, không tạo dự án nào', async ({ page }) => {
    await signUpAndLogin(page, uniqueEmail('chu-kiem-form'))
    await createWorkspaceViaUi(page, 'Nhóm kiểm form')

    await page.getByRole('button', { name: 'Tạo dự án' }).click()
    await expect(page.getByText('Vui lòng nhập tên dự án.')).toBeVisible()
    await page.getByLabel('Tên dự án').first().fill('a'.repeat(101))
    await page.getByRole('button', { name: 'Tạo dự án' }).click()
    await expect(page.getByText('Tên dự án tối đa 100 ký tự.')).toBeVisible()
    await expect(page.getByText('Chưa có dự án nào')).toBeVisible()
  })

  test('tìm theo tên và phân trang (12 dự án chia 2 trang)', async ({ page }) => {
    await signUpAndLogin(page, uniqueEmail('chu-tim-kiem'))
    const workspaceId = await createWorkspaceViaUi(page, 'Nhóm nhiều dự án')
    for (let i = 1; i <= 12; i += 1) await createProjectViaApi(page, workspaceId, `Dự án số ${i}`)
    await createProjectViaApi(page, workspaceId, 'Báo cáo tài chính')
    await page.goto(`/workspaces/${workspaceId}`)

    await expect(page.getByText('Trang 1 / 2')).toBeVisible()
    await expect(projectList(page).getByRole('listitem')).toHaveCount(10)
    await page.getByRole('button', { name: 'Trang sau' }).click()
    await expect(page.getByText('Trang 2 / 2')).toBeVisible()
    await expect(projectList(page).getByRole('listitem')).toHaveCount(3)

    await page.getByLabel('Tìm dự án').fill('tài chính')
    await page.getByRole('button', { name: 'Tìm', exact: true }).click()
    await expect(projectList(page).getByRole('listitem')).toHaveCount(1)
    await expect(projectList(page).getByRole('link', { name: 'Báo cáo tài chính' })).toBeVisible()
  })
})

test.describe('Phân quyền theo vai trò', () => {
  test('member và viewer xem được nhưng không có form tạo/sửa/lưu trữ; gọi API ghi trực tiếp bị 403 và dữ liệu không đổi', async ({ page, browser }) => {
    await signUpAndLogin(page, uniqueEmail('chu-phan-quyen'))
    const workspaceId = await createWorkspaceViaUi(page, 'Nhóm phân quyền')
    const project = await createProjectViaApi(page, workspaceId, 'Dự án nội bộ', 'Chỉ xem')

    for (const role of ['member', 'viewer'] as const) {
      const guest = await newUser(browser, `khach-${role}`)
      await joinWorkspace(page, workspaceId, guest.page, guest.email, role)

      await expect(projectList(guest.page).getByRole('link', { name: 'Dự án nội bộ' })).toBeVisible()
      await expect(guest.page.getByRole('button', { name: 'Tạo dự án' })).toHaveCount(0)

      await projectList(guest.page).getByRole('link', { name: 'Dự án nội bộ' }).click()
      await expect(guest.page.getByRole('heading', { level: 1, name: 'Dự án nội bộ' })).toBeVisible()
      await expect(guest.page.getByText(/chỉ xem được dự án/)).toBeVisible()
      await expect(guest.page.getByRole('button', { name: 'Lưu thay đổi' })).toHaveCount(0)
      await expect(guest.page.getByRole('button', { name: 'Lưu trữ dự án' })).toHaveCount(0)

      // Bỏ qua giao diện, gọi thẳng API: backend mới là nơi quyết định quyền thật.
      const headers = await writeHeaders(guest.page)
      const patch = await guest.page.request.patch(`/api/workspaces/${workspaceId}/projects/${project.id}`, {
        headers,
        data: { version: 1, name: 'Bị chiếm' },
      })
      expect(patch.status()).toBe(403)
      const create = await guest.page.request.post(`/api/workspaces/${workspaceId}/projects`, { headers, data: { name: 'Lén tạo' } })
      expect(create.status()).toBe(403)
      await guest.context.close()
    }

    await page.goto(`/workspaces/${workspaceId}/projects/${project.id}`)
    await expect(page.getByRole('heading', { level: 1, name: 'Dự án nội bộ' })).toBeVisible()
    await expect(page.getByLabel('Tên dự án')).toHaveValue('Dự án nội bộ')
  })

  test('người ngoài nhóm không thấy gì: giao diện báo không tìm thấy, API trả 404 giống như dự án không tồn tại', async ({ page, browser }) => {
    await signUpAndLogin(page, uniqueEmail('chu-bi-mat'))
    const workspaceId = await createWorkspaceViaUi(page, 'Nhóm kín')
    const project = await createProjectViaApi(page, workspaceId, 'Dự án bí mật')

    const stranger = await newUser(browser, 'nguoi-la')
    await stranger.page.goto(`/workspaces/${workspaceId}/projects/${project.id}`)
    await expect(stranger.page.getByText('Không tìm thấy dự án')).toBeVisible()
    await expect(stranger.page.getByText('Dự án bí mật')).toHaveCount(0)

    const real = await stranger.page.request.get(`/api/workspaces/${workspaceId}/projects/${project.id}`)
    const fake = await stranger.page.request.get(
      `/api/workspaces/${workspaceId}/projects/00000000-0000-4000-8000-000000000000`,
    )
    expect(real.status()).toBe(404)
    expect(fake.status()).toBe(404)
    expect((await real.json()).error.message).toBe((await fake.json()).error.message)
    await stranger.context.close()
  })
})

test.describe('Sửa đồng thời (khóa lạc quan)', () => {
  test('hai người cùng sửa một dự án: người lưu sau nhận cảnh báo, nội dung đang gõ được giữ, rồi chọn lưu đè hoặc dùng bản mới', async ({ page, browser }) => {
    await signUpAndLogin(page, uniqueEmail('chu-xung-dot'))
    const workspaceId = await createWorkspaceViaUi(page, 'Nhóm xung đột')
    const project = await createProjectViaApi(page, workspaceId, 'Bản gốc', 'Mô tả gốc')
    const binh = await newUser(browser, 'binh-quan-tri')
    await joinWorkspace(page, workspaceId, binh.page, binh.email, 'admin')

    const url = `/workspaces/${workspaceId}/projects/${project.id}`
    await page.goto(url)
    await binh.page.goto(url)
    await expect(page.getByLabel('Tên dự án')).toHaveValue('Bản gốc')
    await expect(binh.page.getByLabel('Tên dự án')).toHaveValue('Bản gốc')

    // An (owner) lưu trước.
    await page.getByLabel('Tên dự án').fill('Bản của An')
    await page.getByRole('button', { name: 'Lưu thay đổi' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Bản của An' })).toBeVisible()

    // Bình vẫn đang giữ bản cũ (version 1) nên lưu bị từ chối; nội dung Bình gõ không bị mất.
    await binh.page.getByLabel('Tên dự án').fill('Bản của Bình')
    await binh.page.getByRole('button', { name: 'Lưu thay đổi' }).click()
    await expect(binh.page.getByText(/vừa được người khác thay đổi/).first()).toBeVisible()
    await expect(binh.page.getByLabel('Tên dự án')).toHaveValue('Bản của Bình')
    await expect(binh.page.getByRole('heading', { level: 1, name: 'Bản của An' })).toBeVisible()

    // Dữ liệu của An vẫn còn trong database (xác minh qua API, không qua giao diện của Bình).
    const current = await page.request.get(`/api/workspaces/${workspaceId}/projects/${project.id}`)
    expect((await current.json()).data).toMatchObject({ name: 'Bản của An', version: 2 })

    // Bình chọn lưu đè lên bản mới nhất: thành công với version 3.
    await binh.page.getByRole('button', { name: 'Lưu thay đổi' }).click()
    await expect(binh.page.getByRole('heading', { level: 1, name: 'Bản của Bình' })).toBeVisible()
    await expect(binh.page.getByRole('button', { name: 'Dùng bản mới nhất' })).toHaveCount(0)
    const after = await page.request.get(`/api/workspaces/${workspaceId}/projects/${project.id}`)
    expect((await after.json()).data).toMatchObject({ name: 'Bản của Bình', version: 3 })
    await binh.context.close()
  })

  test('xung đột: chọn "Dùng bản mới nhất" bỏ thay đổi của mình và điền lại form bằng bản của người kia', async ({ page, browser }) => {
    await signUpAndLogin(page, uniqueEmail('chu-bo-thay-doi'))
    const workspaceId = await createWorkspaceViaUi(page, 'Nhóm bỏ thay đổi')
    const project = await createProjectViaApi(page, workspaceId, 'Gốc')
    const lan = await newUser(browser, 'lan-quan-tri')
    await joinWorkspace(page, workspaceId, lan.page, lan.email, 'admin')

    const url = `/workspaces/${workspaceId}/projects/${project.id}`
    await page.goto(url)
    await lan.page.goto(url)
    await expect(lan.page.getByLabel('Tên dự án')).toHaveValue('Gốc')

    await page.getByLabel('Tên dự án').fill('Của chủ')
    await page.getByRole('button', { name: 'Lưu thay đổi' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Của chủ' })).toBeVisible()

    await lan.page.getByLabel('Tên dự án').fill('Của Lan')
    await lan.page.getByRole('button', { name: 'Lưu thay đổi' }).click()
    await lan.page.getByRole('button', { name: 'Dùng bản mới nhất' }).click()
    await expect(lan.page.getByLabel('Tên dự án')).toHaveValue('Của chủ')
    await lan.context.close()
  })
})

test.describe('Nhóm lưu trữ và quyền riêng tư', () => {
  test('lưu trữ nhóm: dự án chuyển sang chỉ xem; mặc định danh sách rỗng, chọn "Tất cả" vẫn thấy; khôi phục nhóm thì sửa lại được', async ({ page }) => {
    await signUpAndLogin(page, uniqueEmail('chu-luu-tru-nhom'))
    const workspaceId = await createWorkspaceViaUi(page, 'Nhóm sắp lưu trữ')
    const project = await createProjectViaApi(page, workspaceId, 'Dự án còn lại')

    await page.getByRole('button', { name: 'Lưu trữ nhóm' }).click()
    await page.getByRole('button', { name: 'Xác nhận lưu trữ' }).click()
    await expect(page.getByRole('button', { name: 'Khôi phục nhóm' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Tạo dự án' })).toHaveCount(0)
    await expect(page.getByText('Chưa có dự án nào')).toBeVisible()
    await page.getByLabel('Trạng thái dự án').selectOption('all')
    await expect(projectList(page).getByRole('link', { name: 'Dự án còn lại' })).toBeVisible()

    await page.goto(`/workspaces/${workspaceId}/projects/${project.id}`)
    await expect(page.getByText(/Nhóm này đã được lưu trữ nên không thể chỉnh sửa dự án/)).toBeVisible()
    await expect(page.getByRole('button', { name: 'Lưu thay đổi' })).toHaveCount(0)
    const blocked = await page.request.patch(`/api/workspaces/${workspaceId}/projects/${project.id}`, {
      headers: await writeHeaders(page),
      data: { version: 1, name: 'Vẫn cố sửa' },
    })
    expect(blocked.status()).toBe(409)
    expect((await blocked.json()).error.code).toBe('WORKSPACE_ARCHIVED')

    await page.goto(`/workspaces/${workspaceId}`)
    await page.getByRole('button', { name: 'Khôi phục nhóm' }).click()
    await expect(page.getByRole('button', { name: 'Tạo dự án' })).toBeVisible()
    await expect(projectList(page).getByRole('link', { name: 'Dự án còn lại' })).toBeVisible()
  })

  test('đăng xuất rồi người khác đăng nhập cùng trình duyệt: không thấy tên dự án của người trước', async ({ page, request }) => {
    const emailB = uniqueEmail('chu-sau')
    await registerViaApi(request, emailB)
    await signUpAndLogin(page, uniqueEmail('chu-truoc'))
    const workspaceId = await createWorkspaceViaUi(page, 'Nhóm của người trước')
    await createProjectViaApi(page, workspaceId, 'Dự án riêng tư của người trước')
    await page.goto(`/workspaces/${workspaceId}`)
    await expect(projectList(page).getByRole('link', { name: 'Dự án riêng tư của người trước' })).toBeVisible()
    // Đăng xuất từ trang danh sách nhóm để người sau đăng nhập xong vào thẳng /workspaces.
    await page.getByRole('link', { name: 'Về danh sách nhóm' }).click()
    await expect(page).toHaveURL(/\/workspaces$/)

    // Theo dõi DOM từ lúc đăng xuất: tên dự án cũ không được xuất hiện lại, dù chỉ thoáng qua.
    await page.evaluate(() => {
      const w = window as unknown as { __leaked: boolean }
      w.__leaked = false
      new MutationObserver(() => {
        if (document.body.innerText.includes('Dự án riêng tư của người trước')) w.__leaked = true
      }).observe(document.body, { childList: true, subtree: true, characterData: true })
    })
    await page.getByRole('button', { name: 'Đăng xuất' }).click()
    await expect(page).toHaveURL(/\/login$/)
    // Không tải lại trang (bộ theo dõi DOM còn nguyên): người sau đăng nhập rồi tự tạo nhóm bằng giao diện.
    await loginViaUi(page, emailB)
    await expect(page).toHaveURL(/\/workspaces$/)
    // Đi SANG đúng nhóm của người trước bằng điều hướng trong ứng dụng (không tải lại trang, cache RAM còn nguyên):
    // nếu cache của người trước còn sót, tên dự án sẽ lóe lên ở đây.
    await page.evaluate(path => {
      window.history.pushState({}, '', path)
      window.dispatchEvent(new PopStateEvent('popstate'))
    }, `/workspaces/${workspaceId}`)
    await expect(page.getByText('Không tìm thấy nhóm')).toBeVisible()
    await page.waitForTimeout(500)
    expect(await page.evaluate(() => (window as unknown as { __leaked: boolean }).__leaked)).toBe(false)
  })
})

test.describe('Màn hình hẹp', () => {
  test.use({ viewport: { width: 360, height: 740 } })

  test('trang nhóm có dự án và trang chi tiết dự án không tràn ngang ở 360px', async ({ page }) => {
    await signUpAndLogin(page, uniqueEmail('chu-man-hinh-hep-da'))
    const workspaceId = await createWorkspaceViaUi(page, 'Nhóm có tên khá dài để thử xem phần dự án có bị tràn ngang hay không')
    const project = await createProjectViaApi(
      page,
      workspaceId,
      'Dự án có tên rất dài để thử xem giao diện có bị tràn ngang hay không khi hiển thị',
      'Mô tả khá dài '.repeat(20),
    )
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

    await page.goto(`/workspaces/${workspaceId}`)
    await expect(projectList(page).getByRole('listitem')).toHaveCount(1)
    expect(await overflow()).toBeLessThanOrEqual(0)

    await page.goto(`/workspaces/${workspaceId}/projects/${project.id}`)
    await expect(page.getByRole('button', { name: 'Lưu thay đổi' })).toBeVisible()
    expect(await overflow()).toBeLessThanOrEqual(0)
  })
})
