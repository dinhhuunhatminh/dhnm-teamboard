import { API_ERROR_CODES, type Page } from '@teamboard/contracts'
import { ApiClientError, NetworkError, TimeoutError, type ApiErrorCode, type FieldError } from './errors'

const BASE_PATH = '/api'
const DEFAULT_TIMEOUT_MS = 10_000

// Mã lỗi mà frontend nhận biết = danh sách của backend (packages/contracts). Mã lạ thành UNKNOWN_ERROR.
const KNOWN_CODES = new Set<string>(API_ERROR_CODES)

export type ApiRequestOptions = {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'
  // Thao tác ghi luôn gửi body JSON (rỗng thì {}), theo docs/API.md mục 2.
  body?: Record<string, unknown>
  // CSRF token của phiên hiện tại, giữ trong RAM. Bắt buộc với thao tác ghi khi đã đăng nhập.
  csrfToken?: string
  // Tải tệp lên: body nhị phân thô thay cho JSON (Content-Type là loại tệp). Chỉ dùng cho tải tệp đính kèm.
  raw?: { data: Blob; contentType: string; headers?: Record<string, string> }
  signal?: AbortSignal
  timeoutMs?: number
}

function parseRetryAfter(header: string | null): number | undefined {
  if (!header || !/^\d+$/.test(header)) return undefined
  return Number(header)
}

// Đọc body lỗi theo định dạng { error: { code, message, fields?, requestId } }. Body không đúng định dạng
// (HTML của proxy, văn bản thô) trả null, và thông báo thô đó KHÔNG được đưa ra giao diện.
async function readErrorEnvelope(response: Response) {
  try {
    const json: unknown = await response.json()
    const error = (json as { error?: Record<string, unknown> } | null)?.error
    if (!error || typeof error.code !== 'string' || typeof error.message !== 'string') return null
    return {
      code: error.code,
      message: error.message,
      fields: Array.isArray(error.fields) ? (error.fields as FieldError[]) : undefined,
      requestId: typeof error.requestId === 'string' ? error.requestId : undefined,
    }
  } catch {
    return null
  }
}

// Điểm gọi API duy nhất của frontend (docs/THIET-KE.md mục 8.5):
// - fetch không tự ném lỗi với HTTP 4xx/5xx nên PHẢI kiểm response.ok;
// - thao tác ghi tự thêm X-TeamBoard-Client, Content-Type JSON và X-CSRF-Token;
// - có thời hạn chờ; KHÔNG tự thử lại (thao tác ghi chưa rõ kết quả không được lặp).
async function apiRequest(path: string, options: ApiRequestOptions): Promise<unknown> {
  const method = options.method ?? 'GET'
  const isWrite = method !== 'GET'

  const headers: Record<string, string> = { Accept: 'application/json' }
  if (isWrite) {
    headers['Content-Type'] = options.raw ? options.raw.contentType : 'application/json'
    if (options.raw?.headers) Object.assign(headers, options.raw.headers)
    headers['X-TeamBoard-Client'] = 'web'
    if (options.csrfToken) headers['X-CSRF-Token'] = options.csrfToken
  }

  const timeout = new AbortController()
  const timer = setTimeout(() => timeout.abort(), options.timeoutMs ?? DEFAULT_TIMEOUT_MS)
  const signal = options.signal ? AbortSignal.any([options.signal, timeout.signal]) : timeout.signal

  let response: Response
  try {
    response = await fetch(`${BASE_PATH}${path}`, {
      method,
      headers,
      body: isWrite ? (options.raw ? options.raw.data : JSON.stringify(options.body ?? {})) : undefined,
      // include để bài học khác origin cũng rõ ràng; cùng origin thì hành vi giống same-origin.
      credentials: 'include',
      signal,
    })
  } catch (error) {
    // Người gọi chủ động hủy (đổi trang, đổi nhóm) thì giữ nguyên lỗi hủy để họ bỏ qua.
    if (options.signal?.aborted) throw error
    if (timeout.signal.aborted) throw new TimeoutError()
    throw new NetworkError()
  } finally {
    clearTimeout(timer)
  }

  if (!response.ok) {
    const envelope = await readErrorEnvelope(response)
    const code: ApiErrorCode =
      envelope && KNOWN_CODES.has(envelope.code) ? (envelope.code as ApiErrorCode) : 'UNKNOWN_ERROR'
    throw new ApiClientError(
      response.status,
      code,
      envelope ? envelope.message : 'Đã xảy ra lỗi không xác định',
      {
        fields: envelope?.fields,
        requestId: envelope?.requestId,
        retryAfterSeconds: parseRetryAfter(response.headers.get('Retry-After')),
      },
    )
  }

  // 204 không có body: không parse JSON.
  if (response.status === 204) return undefined

  return response.json()
}

// Một đối tượng hoặc 204: trả phần `data` của { data }.
export async function apiFetch<T = void>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const json = await apiRequest(path, options)
  return json === undefined ? (undefined as T) : (json as { data: T }).data
}

// Phân trang theo docs/API.md mục 6: list trả { data: [...], meta }.
export type { Page, PageMeta } from '@teamboard/contracts'

export async function apiFetchPage<T>(path: string, options: Omit<ApiRequestOptions, 'method' | 'body'> = {}): Promise<Page<T>> {
  return (await apiRequest(path, options)) as Page<T>
}
