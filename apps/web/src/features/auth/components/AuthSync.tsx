import { useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { createAuthChannel } from '../authChannel'
import { resetPrivateState } from '../privateState'

// Khi tab khác của cùng trình duyệt đăng xuất, tab này bỏ dữ liệu riêng tư ngay và về trang đăng nhập.
// Không render gì; chỉ đăng ký lắng nghe trong vòng đời của ứng dụng.
export function AuthSync() {
  const queryClient = useQueryClient()

  useEffect(() => {
    const channel = createAuthChannel(() => resetPrivateState(queryClient))
    return () => channel.close()
  }, [queryClient])

  return null
}
