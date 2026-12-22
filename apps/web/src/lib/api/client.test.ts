import { describe, expect, it } from 'vitest'
import { apiErrorResponse, jsonResponse, stubFetch } from '@/test/utils'
import { apiFetch } from './client'
import { ApiClientError, NetworkError, TimeoutError } from './errors'

describe('apiFetch: request', () => {
  it('GET: gọi /api + path, credentials include, không có header của thao tác ghi', async () => {
    const { calls, mock } = stubFetch(() => jsonResponse(200, { data: { ok: true } }))

    const result = await apiFetch<{ ok: boolean }>('/auth/session')

    expect(result).toEqual({ ok: true })
    expect(calls[0]!.url).toBe('/api/auth/session')
    expect(calls[0]!.method).toBe('GET')
    expect(calls[0]!.headers['Content-Type']).toBeUndefined()
    expect(calls[0]!.headers['X-TeamBoard-Client']).toBeUndefined()
    expect(calls[0]!.headers['X-CSRF-Token']).toBeUndefined()
    expect(mock.mock.calls[0]![1]).toMatchObject({ credentials: 'include' })
    expect(mock.mock.calls[0]![1]!.body).toBeUndefined()
  })

  it('POST: tự thêm X-TeamBoard-Client, Content-Type JSON và gửi body JSON', async () => {
    const { calls } = stubFetch(() => jsonResponse(200, { data: 1 }))

    await apiFetch('/x', { method: 'POST', body: { a: 1 } })

    expect(calls[0]!.headers['X-TeamBoard-Client']).toBe('web')
    expect(calls[0]!.headers['Content-Type']).toBe('application/json')
    expect(calls[0]!.body).toEqual({ a: 1 })
  })

  it('thao tác ghi không có dữ liệu vẫn gửi body {}', async () => {
    const { calls } = stubFetch(() => jsonResponse(204))

    await apiFetch('/auth/logout', { method: 'POST' })

    expect(calls[0]!.body).toEqual({})
  })

  it('chỉ gửi X-CSRF-Token khi được cung cấp', async () => {
    const { calls } = stubFetch(() => jsonResponse(200, { data: 1 }))

    await apiFetch('/x', { method: 'POST', csrfToken: 'a'.repeat(64) })
    await apiFetch('/x', { method: 'POST' })

    expect(calls[0]!.headers['X-CSRF-Token']).toBe('a'.repeat(64))
    expect(calls[1]!.headers['X-CSRF-Token']).toBeUndefined()
  })

  it('PATCH và DELETE cũng là thao tác ghi', async () => {
    const { calls } = stubFetch(() => jsonResponse(200, { data: 1 }))

    await apiFetch('/x', { method: 'PATCH', body: {} })
    await apiFetch('/x', { method: 'DELETE' })

    for (const call of calls) {
      expect(call.headers['X-TeamBoard-Client']).toBe('web')
      expect(call.headers['Content-Type']).toBe('application/json')
    }
  })

  it('204 trả undefined, không parse JSON', async () => {
    stubFetch(() => jsonResponse(204))

    await expect(apiFetch('/auth/logout', { method: 'POST' })).resolves.toBeUndefined()
  })
})

describe('apiFetch: lỗi HTTP', () => {
  it('đổi envelope lỗi thành ApiClientError với code, fields, requestId, status', async () => {
    stubFetch(() =>
      apiErrorResponse(400, 'VALIDATION_ERROR', { fields: [{ path: 'email', message: 'Email không đúng định dạng.' }] }),
    )

    const error = await apiFetch('/x', { method: 'POST' }).catch(e => e)

    expect(error).toBeInstanceOf(ApiClientError)
    expect(error.status).toBe(400)
    expect(error.code).toBe('VALIDATION_ERROR')
    expect(error.fields).toEqual([{ path: 'email', message: 'Email không đúng định dạng.' }])
    expect(error.options.requestId).toBe('req-1')
  })

  it('đọc Retry-After (số giây) của 429', async () => {
    stubFetch(() => apiErrorResponse(429, 'RATE_LIMITED', { headers: { 'Retry-After': '42' } }))

    const error = await apiFetch('/x', { method: 'POST' }).catch(e => e)

    expect(error.code).toBe('RATE_LIMITED')
    expect(error.retryAfterSeconds).toBe(42)
  })

  it('bỏ qua Retry-After không phải số nguyên', async () => {
    stubFetch(() => apiErrorResponse(429, 'RATE_LIMITED', { headers: { 'Retry-After': 'Wed, 21 Oct 2026 07:28:00 GMT' } }))

    const error = await apiFetch('/x', { method: 'POST' }).catch(e => e)

    expect(error.retryAfterSeconds).toBeUndefined()
  })

  it('mã lỗi lạ chuyển thành UNKNOWN_ERROR', async () => {
    stubFetch(() => apiErrorResponse(418, 'MA_LOI_MOI_CHUA_BIET'))

    const error = await apiFetch('/x').catch(e => e)

    expect(error.code).toBe('UNKNOWN_ERROR')
    expect(error.status).toBe(418)
  })

  it('body lỗi là HTML (ví dụ proxy 502) thành UNKNOWN_ERROR và KHÔNG chứa nội dung HTML', async () => {
    stubFetch(
      () => new Response('<html><body>502 Bad Gateway nginx/1.2.3 /var/www/secret</body></html>', { status: 502 }),
    )

    const error = await apiFetch('/x').catch(e => e)

    expect(error).toBeInstanceOf(ApiClientError)
    expect(error.status).toBe(502)
    expect(error.code).toBe('UNKNOWN_ERROR')
    expect(error.message).not.toMatch(/html|nginx|secret|502/i)
  })

  it('JSON lỗi thiếu khóa error hoặc sai kiểu cũng thành UNKNOWN_ERROR', async () => {
    stubFetch(() => jsonResponse(500, { oops: true }))
    expect((await apiFetch('/x').catch(e => e)).code).toBe('UNKNOWN_ERROR')

    stubFetch(() => jsonResponse(500, { error: { code: 5, message: null } }))
    expect((await apiFetch('/x').catch(e => e)).code).toBe('UNKNOWN_ERROR')
  })

  it('không bao giờ tự thử lại: 500 và lỗi mạng chỉ gọi fetch đúng một lần', async () => {
    const first = stubFetch(() => apiErrorResponse(500, 'INTERNAL_ERROR'))
    await apiFetch('/x', { method: 'POST' }).catch(() => {})
    expect(first.mock).toHaveBeenCalledTimes(1)

    const second = stubFetch(() => Promise.reject(new TypeError('Failed to fetch')))
    await apiFetch('/x', { method: 'POST' }).catch(() => {})
    expect(second.mock).toHaveBeenCalledTimes(1)
  })
})

describe('apiFetch: mất mạng, quá hạn, hủy', () => {
  it('lỗi mạng (không có phản hồi) thành NetworkError, không phải ApiClientError', async () => {
    stubFetch(() => Promise.reject(new TypeError('Failed to fetch')))

    const error = await apiFetch('/x').catch(e => e)

    expect(error).toBeInstanceOf(NetworkError)
    expect(error).not.toBeInstanceOf(ApiClientError)
  })

  it('quá thời hạn chờ thành TimeoutError (kết quả thao tác ghi chưa xác định)', async () => {
    stubFetch(
      (_call, init) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal!.addEventListener('abort', () => reject(new DOMException('đã hủy', 'AbortError')))
        }),
    )

    const error = await apiFetch('/x', { method: 'POST', timeoutMs: 20 }).catch(e => e)

    expect(error).toBeInstanceOf(TimeoutError)
  })

  it('người gọi chủ động hủy thì giữ nguyên lỗi hủy, không nhầm với mất mạng hay quá hạn', async () => {
    stubFetch(
      (_call, init) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal!.addEventListener('abort', () => reject(new DOMException('đã hủy', 'AbortError')))
        }),
    )
    const controller = new AbortController()

    const pending = apiFetch('/x', { signal: controller.signal, timeoutMs: 5_000 }).catch(e => e)
    controller.abort()
    const error = await pending

    expect(error).not.toBeInstanceOf(NetworkError)
    expect(error).not.toBeInstanceOf(TimeoutError)
    expect(error.name).toBe('AbortError')
  })
})
