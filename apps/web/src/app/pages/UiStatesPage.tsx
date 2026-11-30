import { useEffect, useState } from 'react'
import { EmptyState } from '@/components/feedback/EmptyState'
import { ErrorState } from '@/components/feedback/ErrorState'
import { LoadingState } from '@/components/feedback/LoadingState'

const states = [
  { value: 'loading', label: 'Đang tải' },
  { value: 'empty', label: 'Trống' },
  { value: 'error', label: 'Lỗi' },
  { value: 'success', label: 'Có dữ liệu' },
] as const

type DemoState = (typeof states)[number]['value']

const demoWorkspaces = ['Nhóm Web — mẫu', 'Nhóm Học — mẫu']

export function UiStatesPage() {
  const [state, setState] = useState<DemoState>('loading')
  const [isRetrying, setIsRetrying] = useState(false)

  useEffect(() => {
    if (!isRetrying) return

    const timeout = window.setTimeout(() => {
      setState('success')
      setIsRetrying(false)
    }, 800)

    return () => window.clearTimeout(timeout)
  }, [isRetrying])

  function selectState(nextState: DemoState) {
    setIsRetrying(false)
    setState(nextState)
  }

  function retryDemo() {
    setState('loading')
    setIsRetrying(true)
  }

  return (
    <section className="space-y-6" aria-labelledby="ui-states-heading">
      <header className="space-y-2">
        <p className="text-sm font-medium text-muted-foreground">Minh họa phát triển · Không gọi API</p>
        <h1 id="ui-states-heading" className="text-3xl font-semibold tracking-tight">Trạng thái giao diện</h1>
        <p className="max-w-2xl text-muted-foreground">
          Chọn trạng thái để xem cách giao diện phản hồi. Dữ liệu bên dưới là dữ liệu mẫu;
          nút Thử lại mô phỏng tải thành công sau 0,8 giây.
        </p>
      </header>

      <fieldset className="space-y-3 rounded-lg border p-4">
        <legend className="px-1 text-sm font-medium">Chọn trạng thái minh họa</legend>
        <div className="flex flex-wrap gap-x-6 gap-y-3">
          {states.map(({ value, label }) => (
            <label key={value} className="flex cursor-pointer items-center gap-2 text-sm">
              <input
                type="radio"
                name="ui-state"
                value={value}
                checked={state === value}
                onChange={() => selectState(value)}
                className="size-4 accent-primary"
              />
              {label}
            </label>
          ))}
        </div>
      </fieldset>

      <section aria-label="Kết quả minh họa">
        {state === 'loading' && <LoadingState message="Đang tải workspace mẫu…" />}
        {state === 'empty' && (
          <EmptyState
            title="Chưa có workspace mẫu"
            description="Danh sách minh họa đang trống. Khi có dữ liệu, các workspace sẽ xuất hiện ở đây."
          />
        )}
        {state === 'error' && (
          <ErrorState
            title="Không tải được workspace mẫu"
            description="Đã xảy ra lỗi minh họa. Bạn có thể thử tải lại."
            onRetry={retryDemo}
          />
        )}
        {state === 'success' && (
          <div className="space-y-3">
            <p role="status" className="text-sm text-muted-foreground">Đã tải 2 workspace mẫu.</p>
            <ul aria-label="Workspace minh họa" className="grid gap-3 sm:grid-cols-2">
              {demoWorkspaces.map(name => (
                <li key={name} className="rounded-lg border p-5 font-medium">{name}</li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </section>
  )
}
