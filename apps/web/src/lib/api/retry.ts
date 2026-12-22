import { NetworkError, TimeoutError } from './errors'

// Chỉ thử lại lỗi mạng/timeout (không có phản hồi từ server) và tối đa 2 lần. Dùng cho query GET, an toàn để lặp.
// Lỗi do server trả (4xx/5xx) hiện ra để người dùng quyết định; thao tác ghi không bao giờ dùng hàm này.
export function retryTransient(failureCount: number, error: Error): boolean {
  return (error instanceof NetworkError || error instanceof TimeoutError) && failureCount < 2
}
