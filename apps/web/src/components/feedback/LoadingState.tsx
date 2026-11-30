import { LoaderCircle } from 'lucide-react'

type LoadingStateProps = {
  message?: string
}

export function LoadingState({ message = 'Đang tải dữ liệu…' }: LoadingStateProps) {
  return (
    <div role="status" className="flex items-center justify-center gap-3 rounded-lg border p-8 text-sm text-muted-foreground">
      <LoaderCircle aria-hidden="true" className="size-5 shrink-0 motion-safe:animate-spin" />
      <p>{message}</p>
    </div>
  )
}
