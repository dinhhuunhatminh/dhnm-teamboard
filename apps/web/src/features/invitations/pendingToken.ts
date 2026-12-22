// Token mời đi trong fragment của link (#token=...): trình duyệt không gửi fragment lên máy chủ nên token không lọt vào
// log truy cập. Nếu người nhận phải đăng nhập/đăng ký trước, token được giữ tạm trong sessionStorage của TAB này
// (mất khi đóng tab, không chia sẻ giữa các tab) và xóa ngay khi nhận xong hoặc người dùng bỏ lời mời
// (docs/API.md mục 9). Không bao giờ ghi token vào localStorage, URL hay log.
const KEY = 'teamboard.pendingInvitationToken'
const TOKEN_FORMAT = /^[0-9a-f]{64}$/
const TOKEN_IN_HASH = /^#token=([0-9a-f]{64})$/

export function tokenFromHash(hash: string): string | null {
  return TOKEN_IN_HASH.exec(hash)?.[1] ?? null
}

export function savePendingToken(token: string): void {
  try {
    sessionStorage.setItem(KEY, token)
  } catch {
    // Trình duyệt chặn lưu trữ: người dùng vẫn nhận được lời mời nếu không phải đăng nhập giữa chừng.
  }
}

export function loadPendingToken(): string | null {
  try {
    const value = sessionStorage.getItem(KEY)
    return value && TOKEN_FORMAT.test(value) ? value : null
  } catch {
    return null
  }
}

export function clearPendingToken(): void {
  try {
    sessionStorage.removeItem(KEY)
  } catch {
    // Không có gì để xóa.
  }
}
