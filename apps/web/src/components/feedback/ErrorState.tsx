import { CircleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'

type ErrorStateProps = {
  title: string
  description: string
  onRetry?: () => void
}

export function ErrorState({ title, description, onRetry }: ErrorStateProps) {
  return (
    <div className="space-y-4 rounded-lg border p-6">
      <div role="alert" className="flex items-start gap-3">
        <CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-destructive" />
        <div className="space-y-1">
          <p className="font-medium">{title}</p>
          <p className="text-sm text-muted-foreground">{description}</p>
        </div>
      </div>
      {onRetry && (
        <Button type="button" variant="outline" onClick={onRetry}>
          Thử lại
        </Button>
      )}
    </div>
  )
}
