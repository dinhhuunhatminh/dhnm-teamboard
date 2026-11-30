import { useState } from 'react'
import { Button } from '@/components/ui/button'

export default function App() {
  const [checked, setChecked] = useState(false)

  return (
    <main className="mx-auto max-w-5xl space-y-4 px-4 py-8 sm:px-6">
      <h1 className="text-3xl font-semibold tracking-tight">TeamBoard</h1>
      <p className="text-muted-foreground">Không gian làm việc của nhóm.</p>
      <Button type="button" onClick={() => setChecked(true)}>
        Kiểm tra giao diện
      </Button>
      <p role="status" className="text-sm text-muted-foreground">
        {checked ? 'Nút bấm hoạt động.' : ''}
      </p>
    </main>
  )
}
