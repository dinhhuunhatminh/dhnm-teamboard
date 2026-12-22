const CHANNEL_NAME = 'teamboard-auth'

type AuthMessage = { type: 'logout' }

// Báo cho các tab khác của CÙNG trình duyệt biết đã đăng xuất để chúng bỏ dữ liệu riêng tư ngay
// (docs/TRANSACTION.md mục 7). Chỉ để dọn giao diện: backend vẫn là nơi quyết định phiên hợp lệ.
export function createAuthChannel(onLogout: () => void): { postLogout: () => void; close: () => void } {
  if (typeof BroadcastChannel === 'undefined') {
    return { postLogout: () => {}, close: () => {} }
  }

  const channel = new BroadcastChannel(CHANNEL_NAME)
  channel.onmessage = (event: MessageEvent<AuthMessage>) => {
    if (event.data?.type === 'logout') onLogout()
  }

  return {
    postLogout: () => channel.postMessage({ type: 'logout' } satisfies AuthMessage),
    close: () => channel.close(),
  }
}
