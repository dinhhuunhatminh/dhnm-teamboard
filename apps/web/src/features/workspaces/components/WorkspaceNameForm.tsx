import { zodResolver } from '@hookform/resolvers/zod'
import { useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import { TextField } from '@/features/auth/components/TextField'
import { isApiError } from '@/lib/api/errors'
import type { Workspace } from '../api'
import { describeWorkspaceError } from '../errorMessages'
import { workspaceFormSchema, type WorkspaceFormInput, type WorkspaceFormOutput } from '../schemas'

type WorkspaceNameFormProps = {
  // Dùng cho id/nhãn/thông báo lỗi: tạo mới hoặc đổi tên.
  action: 'create' | 'rename'
  idPrefix: string
  submitLabel: string
  pendingLabel: string
  initialName?: string
  // Gọi API; ném lỗi nếu thất bại. Form lo phần hiển thị lỗi.
  submit: (name: string) => Promise<Workspace>
  onSuccess?: (workspace: Workspace) => void
}

// Form một ô "Tên nhóm" dùng chung cho tạo mới và đổi tên.
export function WorkspaceNameForm({
  action,
  idPrefix,
  submitLabel,
  pendingLabel,
  initialName = '',
  submit,
  onSuccess,
}: WorkspaceNameFormProps) {
  const [pending, setPending] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  // Cờ đổi ngay lập tức để bấm nhanh nhiều lần chỉ gửi một request (state của React cập nhật chậm hơn một nhịp).
  const inFlight = useRef(false)

  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors },
  } = useForm<WorkspaceFormInput, unknown, WorkspaceFormOutput>({
    resolver: zodResolver(workspaceFormSchema),
    defaultValues: { name: initialName },
  })

  async function onValid(values: WorkspaceFormOutput) {
    if (inFlight.current) return
    inFlight.current = true
    setPending(true)
    setFormError(null)
    try {
      const workspace = await submit(values.name)
      // Tạo mới: xóa ô nhập. Đổi tên: hiện đúng tên server đã lưu (đã trim).
      reset({ name: action === 'rename' ? workspace.name : '' })
      onSuccess?.(workspace)
    } catch (error) {
      // Giữ nguyên nội dung form để người dùng sửa và gửi lại.
      if (isApiError(error, 'VALIDATION_ERROR')) {
        const field = error.fields.find(item => item.path === 'name')
        if (field) {
          setError('name', { message: field.message })
          return
        }
      }
      setFormError(describeWorkspaceError(error, action))
    } finally {
      inFlight.current = false
      setPending(false)
    }
  }

  return (
    <form noValidate className="space-y-3" aria-busy={pending} onSubmit={handleSubmit(onValid)}>
      <TextField
        id={`${idPrefix}-name`}
        label="Tên nhóm"
        autoComplete="off"
        error={errors.name?.message}
        {...register('name')}
      />
      {formError && (
        <p role="alert" className="text-sm text-destructive">
          {formError}
        </p>
      )}
      <Button type="submit" disabled={pending}>
        {pending ? pendingLabel : submitLabel}
      </Button>
    </form>
  )
}
