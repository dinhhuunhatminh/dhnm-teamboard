import { QueryClientProvider, type QueryClient } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import type { ReactElement } from 'react'
import { MemoryRouter, type InitialEntry } from 'react-router'
import { vi } from 'vitest'
import { createAppQueryClient } from '@/app/queryClient'
import type { SessionBootstrap } from '@/features/auth/api'

export const session: SessionBootstrap = {
  user: { id: '11111111-1111-4111-8111-111111111111', email: 'an@example.com', createdAt: '2026-12-04T00:00:00.000Z' },
  csrfToken: 'c'.repeat(64),
  expiresAt: '2026-12-11T00:00:00.000Z',
}

export function jsonResponse(status: number, body?: unknown, headers: Record<string, string> = {}): Response {
  // 204 không được có body (Response ném lỗi nếu có).
  if (status === 204) return new Response(null, { status })
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  })
}

export function apiErrorResponse(
  status: number,
  code: string,
  extra: { fields?: { path: string; message: string }[]; headers?: Record<string, string> } = {},
): Response {
  return jsonResponse(
    status,
    { error: { code, message: 'thông báo của server', requestId: 'req-1', ...(extra.fields ? { fields: extra.fields } : {}) } },
    extra.headers,
  )
}

export type FetchCall = { url: string; method: string; headers: Record<string, string>; body: unknown; raw?: BodyInit | null }

// Thay fetch toàn cục bằng bản giả; trả về mock để kiểm số lần gọi và nội dung request.
// vi.unstubAllGlobals() ở src/test/setup.ts tự khôi phục sau mỗi test.
export function stubFetch(handler: (call: FetchCall, init: RequestInit) => Response | Promise<Response>) {
  const calls: FetchCall[] = []
  const mock = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const call: FetchCall = {
      url: String(input),
      method: init.method ?? 'GET',
      headers: (init.headers ?? {}) as Record<string, string>,
      body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
      raw: typeof init.body === 'string' ? undefined : init.body,
    }
    calls.push(call)
    return handler(call, init)
  })
  vi.stubGlobal('fetch', mock)
  return { mock, calls }
}

// Promise bên ngoài điều khiển được, để giữ một request "đang chờ" rồi mới trả lời.
export function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(r => {
    resolve = r
  })
  return { promise, resolve }
}

export function renderWithProviders(
  ui: ReactElement,
  options: { entries?: InitialEntry[]; queryClient?: QueryClient } = {},
) {
  const queryClient = options.queryClient ?? createAppQueryClient()
  const result = render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={options.entries ?? ['/']}>{ui}</MemoryRouter>
    </QueryClientProvider>,
  )
  return { ...result, queryClient }
}

// Trang chi tiết nhóm/công việc có mục nhật ký hoạt động; các server giả của test khác chỉ cần trả trang trống.
export const emptyActivityResponse = () =>
  jsonResponse(200, { data: [], meta: { page: 1, limit: 20, total: 0, totalPages: 0 } })

export const emptySummaryResponse = () =>
  jsonResponse(200, {
    data: { projects: 0, tasks: { todo: 0, inProgress: 0, done: 0, total: 0 }, overdue: 0, unassigned: 0, mine: { open: 0, overdue: 0 } },
  })
