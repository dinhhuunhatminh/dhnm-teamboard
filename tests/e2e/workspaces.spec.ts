import { expect, test } from '@playwright/test'
import { loginViaUi, signUpAndLogin, uniqueEmail } from './support/auth'
import { joinWorkspace, workspaceHeader } from './support/invitations'
import {
  createWorkspaceViaApi,
  createWorkspaceViaUi,
  registerViaApi,
  WORKSPACE_DETAIL_URL,
} from './support/workspaces'

// Luồng workspace chạy qua trình duyệt thật → frontend → backend → PostgreSQL (database teamboard_e2e_test).
// Mỗi test dùng tài khoản riêng nên danh sách nhóm của test này không lẫn với test khác.

const listItems = (page: import('@playwright/test').Page) => page.getByRole('main').getByRole('listitem')

test.describe('Tạo nhóm', () => {
  test('tạo nhóm thành công: sang trang chi tiết với vai trò Chủ sở hữu, và nhóm có trong danh sách', async ({ page }) => {
    await signUpAndLogin(page, uniqueEmail('tao-nhom'))
    await expect(page.getByText('Bạn chưa có nhóm nào')).toBeVisible()

    await page.getByRole('textbox', { name: 'Tên nhóm' }).fill('  Nhóm Marketing  ')
    await page.getByRole('button', { name: 'Tạo nhóm' }).click()

    await expect(page).toHaveURL(WORKSPACE_DETAIL_URL)
    await expect(page.getByRole('heading', { name: 'Nhóm Marketing', level: 1 })).toBeVisible()
    // Chỉ xét vùng đầu trang: danh sách thành viên bên dưới cũng có chữ "Chủ sở hữu" (chính người tạo nhóm).
    await expect(workspaceHeader(page)).toContainText('Chủ sở hữu')

    await page.getByRole('link', { name: 'Về danh sách nhóm' }).click()
    await expect(listItems(page)).toHaveCount(1)
    await expect(listItems(page).first()).toContainText('Nhóm Marketing')
    await expect(listItems(page).first()).toContainText('Chủ sở hữu')
  })

  test('tên rỗng hoặc quá dài bị chặn ngay trên trình duyệt, không tạo nhóm', async ({ page }) => {
    await signUpAndLogin(page, uniqueEmail('ten-sai'))
    let sentCreate = false
    page.on('request', request => {
      if (request.method() === 'POST' && request.url().endsWith('/api/workspaces')) sentCreate = true
    })

    await page.getByRole('button', { name: 'Tạo nhóm' }).click()
    await expect(page.getByText('Vui lòng nhập tên nhóm.')).toBeVisible()

    await page.getByRole('textbox', { name: 'Tên nhóm' }).fill('a'.repeat(101))
    await page.getByRole('button', { name: 'Tạo nhóm' }).click()
    await expect(page.getByText('Tên nhóm tối đa 100 ký tự.')).toBeVisible()

    expect(sentCreate).toBe(false)
    await expect(page).toHaveURL(/\/workspaces$/)
  })
})

test.describe('Cô lập dữ liệu giữa người dùng', () => {
  test('người khác không thấy nhóm của mình trong danh sách; vào thẳng URL nhận "Không tìm thấy nhóm"', async ({ page, browser }) => {
    await signUpAndLogin(page, uniqueEmail('chu-nhom'))
    const workspaceId = await createWorkspaceViaUi(page, 'Nhóm riêng tư')

    // Người thứ hai ở context riêng (cookie riêng), như một trình duyệt khác.
    const other = await browser.newContext()
    const otherPage = await other.newPage()
    await signUpAndLogin(otherPage, uniqueEmail('nguoi-la'))

    await expect(otherPage.getByText('Bạn chưa có nhóm nào')).toBeVisible()
    await expect(otherPage.getByText('Nhóm riêng tư')).toHaveCount(0)

    // Nhóm có thật nhưng người này ngoài nhóm: phải giống hệt nhóm không tồn tại.
    await otherPage.goto(`/workspaces/${workspaceId}`)
    await expect(otherPage.getByText('Không tìm thấy nhóm')).toBeVisible()
    await otherPage.goto('/workspaces/00000000-0000-4000-8000-000000000000')
    await expect(otherPage.getByText('Không tìm thấy nhóm')).toBeVisible()

    // Gọi thẳng API cũng nhận 404, không phải 403 (không lộ nhóm có tồn tại).
    const direct = await otherPage.request.get(`/api/workspaces/${workspaceId}`)
    expect(direct.status()).toBe(404)
    await other.close()
  })

  test('đăng xuất rồi người khác đăng nhập trên CÙNG trình duyệt: không thấy dữ liệu của người trước', async ({ page, request }) => {
    const emailA = uniqueEmail('nguoi-truoc')
    const emailB = uniqueEmail('nguoi-sau')
    await registerViaApi(request, emailB)

    await signUpAndLogin(page, emailA)
    await createWorkspaceViaUi(page, 'Nhóm của người trước')
    await page.getByRole('link', { name: 'Về danh sách nhóm' }).click()
    await expect(page.getByText('Nhóm của người trước')).toBeVisible()

    await page.getByRole('button', { name: 'Đăng xuất' }).click()
    await expect(page).toHaveURL(/\/login$/)

    // Dữ liệu cũ nếu còn trong cache chỉ lóe lên vài mili-giây rồi bị tải lại, kiểm trạng thái cuối sẽ không thấy.
    // Nên cài bộ theo dõi DOM TRƯỚC khi người sau đăng nhập (trang không tải lại nên bộ theo dõi còn nguyên) và
    // ghi lại nếu tên nhóm của người trước từng xuất hiện, dù chỉ thoáng qua.
    await page.evaluate(() => {
      const w = window as unknown as { __leaked: boolean }
      w.__leaked = false
      new MutationObserver(() => {
        if (document.body.innerText.includes('Nhóm của người trước')) w.__leaked = true
      }).observe(document.body, { childList: true, subtree: true, characterData: true })
    })

    await loginViaUi(page, emailB)
    await expect(page).toHaveURL(/\/workspaces$/)
    await expect(page.getByText('Bạn chưa có nhóm nào')).toBeVisible()

    expect(await page.evaluate(() => (window as unknown as { __leaked: boolean }).__leaked)).toBe(false)
  })
})

test.describe('Đổi tên', () => {
  test('đổi tên: tiêu đề đổi ngay và danh sách phản ánh tên mới', async ({ page }) => {
    await signUpAndLogin(page, uniqueEmail('doi-ten'))
    await createWorkspaceViaUi(page, 'Tên cũ')

    await page.getByRole('textbox', { name: 'Tên nhóm' }).fill('Tên mới')
    await page.getByRole('button', { name: 'Lưu tên mới' }).click()

    await expect(page.getByRole('heading', { name: 'Tên mới', level: 1 })).toBeVisible()
    await page.getByRole('link', { name: 'Về danh sách nhóm' }).click()
    await expect(listItems(page)).toHaveCount(1)
    await expect(listItems(page).first()).toContainText('Tên mới')
    await expect(page.getByText('Tên cũ')).toHaveCount(0)
  })
})

test.describe('Lưu trữ và khôi phục', () => {
  test('lưu trữ có xác nhận: nhóm rời khỏi danh sách mặc định, thấy ở bộ lọc "Đã lưu trữ", khôi phục thì trở lại', async ({ page }) => {
    await signUpAndLogin(page, uniqueEmail('luu-tru'))
    await createWorkspaceViaUi(page, 'Nhóm sẽ cất')

    // Hủy ở bước xác nhận thì không có gì thay đổi.
    await page.getByRole('button', { name: 'Lưu trữ nhóm' }).click()
    await page.getByRole('button', { name: 'Hủy' }).click()
    await expect(page.getByText(/đã được lưu trữ nên không thể chỉnh sửa/)).toHaveCount(0)

    await page.getByRole('button', { name: 'Lưu trữ nhóm' }).click()
    await page.getByRole('button', { name: 'Xác nhận lưu trữ' }).click()
    await expect(page.getByText(/đã được lưu trữ nên không thể chỉnh sửa/)).toBeVisible()
    // Nhóm đã lưu trữ không đổi tên được.
    await expect(page.getByRole('textbox', { name: 'Tên nhóm' })).toHaveCount(0)

    await page.getByRole('link', { name: 'Về danh sách nhóm' }).click()
    await expect(page.getByText('Bạn chưa có nhóm nào')).toBeVisible()

    await page.getByLabel('Hiển thị').selectOption('archived')
    await expect(page).toHaveURL(/archive=archived/)
    await expect(listItems(page)).toHaveCount(1)
    await expect(listItems(page).first()).toContainText('Nhóm sẽ cất')
    await expect(listItems(page).first()).toContainText('Đã lưu trữ')

    await listItems(page).first().getByRole('link').click()
    await page.getByRole('button', { name: 'Khôi phục nhóm' }).click()
    await expect(page.getByRole('button', { name: 'Lưu trữ nhóm' })).toBeVisible()
    await expect(page.getByRole('textbox', { name: 'Tên nhóm' })).toBeVisible()

    await page.getByRole('link', { name: 'Về danh sách nhóm' }).click()
    await expect(listItems(page)).toHaveCount(1)
    await expect(listItems(page).first()).toContainText('Nhóm sẽ cất')
  })

  test('hai tab cùng một người: tab kia đã lưu trữ rồi, tab này bấm lưu trữ nhận thông báo rõ và giao diện tự khớp lại', async ({ context }) => {
    const first = await context.newPage()
    await signUpAndLogin(first, uniqueEmail('hai-tab-ws'))
    const workspaceId = await createWorkspaceViaUi(first, 'Nhóm tranh nhau')

    const second = await context.newPage()
    await second.goto(`/workspaces/${workspaceId}`)
    await expect(second.getByRole('button', { name: 'Lưu trữ nhóm' })).toBeVisible()

    // Tab 2 lưu trữ trước.
    await second.getByRole('button', { name: 'Lưu trữ nhóm' }).click()
    await second.getByRole('button', { name: 'Xác nhận lưu trữ' }).click()
    await expect(second.getByText(/đã được lưu trữ nên không thể chỉnh sửa/)).toBeVisible()

    // Tab 1 vẫn đang hiện nút "Lưu trữ nhóm" (dữ liệu cũ) và bấm tiếp.
    await first.getByRole('button', { name: 'Lưu trữ nhóm' }).click()
    await first.getByRole('button', { name: 'Xác nhận lưu trữ' }).click()

    await expect(first.getByText(/đã được lưu trữ nên không thể chỉnh sửa/)).toBeVisible()
    await expect(first.getByRole('button', { name: 'Lưu trữ nhóm' })).toHaveCount(0)
  })
})

test.describe('Tìm kiếm, lọc và phân trang', () => {
  test('tìm theo tên không phân biệt hoa thường; bộ lọc nằm trong URL và còn nguyên sau khi tải lại', async ({ page }) => {
    await signUpAndLogin(page, uniqueEmail('tim-kiem'))
    await createWorkspaceViaApi(page, 'Kế hoạch Quý 1')
    await createWorkspaceViaApi(page, 'Marketing')
    await createWorkspaceViaApi(page, 'Giảm giá 50% mùa hè')
    await page.goto('/workspaces')
    await expect(listItems(page)).toHaveCount(3)

    await page.getByLabel('Tìm theo tên').fill('MARKET')
    await page.getByRole('button', { name: 'Tìm' }).click()
    await expect(listItems(page)).toHaveCount(1)
    await expect(listItems(page).first()).toContainText('Marketing')
    await expect(page).toHaveURL(/q=MARKET/)

    await page.reload()
    await expect(listItems(page)).toHaveCount(1)
    await expect(page.getByLabel('Tìm theo tên')).toHaveValue('MARKET')

    // Ký tự % trong từ khóa được coi là ký tự thường, không phải ký tự đại diện.
    await page.getByLabel('Tìm theo tên').fill('50%')
    await page.getByRole('button', { name: 'Tìm' }).click()
    await expect(listItems(page)).toHaveCount(1)
    await expect(listItems(page).first()).toContainText('Giảm giá 50% mùa hè')

    await page.getByLabel('Tìm theo tên').fill('không có nhóm nào tên vậy')
    await page.getByRole('button', { name: 'Tìm' }).click()
    await expect(page.getByText('Không có nhóm phù hợp')).toBeVisible()
    await page.getByRole('button', { name: 'Xóa bộ lọc' }).click()
    await expect(listItems(page)).toHaveCount(3)
  })

  test('11 nhóm chia hai trang: trang 1 có 10 nhóm mới nhất, trang 2 có nhóm cũ nhất; URL giữ số trang', async ({ page }) => {
    await signUpAndLogin(page, uniqueEmail('phan-trang'))
    for (let i = 1; i <= 11; i++) {
      await createWorkspaceViaApi(page, `Nhóm ${String(i).padStart(2, '0')}`)
    }
    await page.goto('/workspaces')

    await expect(listItems(page)).toHaveCount(10)
    await expect(listItems(page).first()).toContainText('Nhóm 11')
    await expect(page.getByText('Trang 1 / 2 (11 nhóm)')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Trang trước' })).toBeDisabled()

    await page.getByRole('button', { name: 'Trang sau' }).click()
    await expect(page).toHaveURL(/page=2/)
    await expect(listItems(page)).toHaveCount(1)
    await expect(listItems(page).first()).toContainText('Nhóm 01')
    await expect(page.getByRole('button', { name: 'Trang sau' })).toBeDisabled()

    // Tải lại giữ nguyên trang 2.
    await page.reload()
    await expect(listItems(page).first()).toContainText('Nhóm 01')
  })

  test('URL có tham số sai (page, archive) vẫn hiện danh sách bình thường, không báo lỗi', async ({ page }) => {
    await signUpAndLogin(page, uniqueEmail('url-sai'))
    await createWorkspaceViaApi(page, 'Nhóm còn sống')

    await page.goto('/workspaces?page=abc&archive=zzz')
    await expect(listItems(page)).toHaveCount(1)
    await expect(page.getByRole('alert')).toHaveCount(0)

    // Trang vượt quá dữ liệu: có lối về trang đầu.
    await page.goto('/workspaces?page=9')
    await expect(page.getByText('Trang này không có nhóm nào')).toBeVisible()
    await page.getByRole('button', { name: 'Về trang đầu' }).click()
    await expect(listItems(page)).toHaveCount(1)
  })
})

test.describe('Giao diện theo vai trò', () => {
  test('admin đổi được tên nhưng không thấy Lưu trữ; viewer chỉ xem, không có form hay nút thay đổi', async ({ page, browser }) => {
    const ownerPage = page
    await signUpAndLogin(ownerPage, uniqueEmail('owner-vai-tro'))
    const workspaceId = await createWorkspaceViaUi(ownerPage, 'Nhóm nhiều vai trò')

    const adminEmail = uniqueEmail('admin')
    const viewerEmail = uniqueEmail('viewer')
    const adminContext = await browser.newContext()
    const viewerContext = await browser.newContext()
    const adminPage = await adminContext.newPage()
    const viewerPage = await viewerContext.newPage()
    await signUpAndLogin(adminPage, adminEmail)
    await signUpAndLogin(viewerPage, viewerEmail)
    // Đưa hai người vào nhóm bằng đúng luồng mời thật (chủ nhóm tạo lời mời, người đó mở link và nhận).
    await joinWorkspace(ownerPage, workspaceId, adminPage, adminEmail, 'admin')
    await joinWorkspace(ownerPage, workspaceId, viewerPage, viewerEmail, 'viewer')

    // Admin: thấy nhóm trong danh sách với đúng vai trò, đổi tên được, không có nút lưu trữ.
    await adminPage.goto('/workspaces')
    await expect(listItems(adminPage).first()).toContainText('Quản trị viên')
    await adminPage.goto(`/workspaces/${workspaceId}`)
    await expect(adminPage.getByRole('heading', { name: 'Đổi tên nhóm' })).toBeVisible()
    await expect(adminPage.getByRole('button', { name: 'Lưu trữ nhóm' })).toHaveCount(0)
    await adminPage.getByRole('textbox', { name: 'Tên nhóm' }).fill('Admin đã đổi tên')
    await adminPage.getByRole('button', { name: 'Lưu tên mới' }).click()
    await expect(adminPage.getByRole('heading', { name: 'Admin đã đổi tên', level: 1 })).toBeVisible()

    // Viewer: chỉ xem; tên mới do admin đặt hiện ra khi tải trang.
    await viewerPage.goto(`/workspaces/${workspaceId}`)
    await expect(viewerPage.getByRole('heading', { name: 'Admin đã đổi tên', level: 1 })).toBeVisible()
    await expect(viewerPage.getByText(/chỉ xem được thông tin nhóm/)).toBeVisible()
    await expect(viewerPage.getByRole('textbox', { name: 'Tên nhóm' })).toHaveCount(0)
    await expect(viewerPage.getByRole('button', { name: /Lưu trữ|Khôi phục|Lưu tên/ })).toHaveCount(0)

    // Dù giao diện ẩn nút, viewer gọi thẳng API vẫn bị backend từ chối: quyền thật nằm ở server.
    const session = await viewerPage.request.get('/api/auth/session')
    const csrf = (await session.json()).data.csrfToken as string
    const forced = await viewerPage.request.patch(`/api/workspaces/${workspaceId}`, {
      headers: { Origin: 'http://127.0.0.1:5174', 'X-TeamBoard-Client': 'web', 'X-CSRF-Token': csrf },
      data: { name: 'Viewer cố đổi' },
    })
    expect(forced.status()).toBe(403)

    await adminContext.close()
    await viewerContext.close()
  })
})

test.describe('Bố cục trên màn hình hẹp', () => {
  test.use({ viewport: { width: 360, height: 740 } })

  test('danh sách và chi tiết nhóm không tràn ngang ở 360px', async ({ page }) => {
    await signUpAndLogin(page, uniqueEmail('man-hinh-hep'))
    await createWorkspaceViaApi(page, 'Một nhóm có tên khá dài để thử xem giao diện có bị tràn ra ngoài màn hình hẹp hay không')
    await page.goto('/workspaces')
    await expect(listItems(page)).toHaveCount(1)

    const overflow = () =>
      page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(await overflow()).toBeLessThanOrEqual(0)

    await listItems(page).first().getByRole('link').click()
    await expect(page).toHaveURL(WORKSPACE_DETAIL_URL)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    expect(await overflow()).toBeLessThanOrEqual(0)
  })
})
