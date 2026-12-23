import { zodResolver } from '@hookform/resolvers/zod'
import { useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { TextField } from '@/features/auth/components/TextField'
import { isApiError } from '@/lib/api/errors'
import { cn } from '@/lib/utils'
import type { Project } from '../api'
import { describeProjectError } from '../errorMessages'
import { projectFormSchema, type ProjectFormInput, type ProjectFormOutput } from '../schemas'

type ProjectFormProps = {
  action: 'create' | 'update'
  idPrefix: string
  submitLabel: string
  pendingLabel: string
  initial?: { name: string; description: string }
  // Gọi API; ném lỗi nếu thất bại. Form lo phần hiển thị lỗi và GIỮ nguyên nội dung người dùng đã nhập.
  submit: (values: ProjectFormOutput) => Promise<Project>
  onSuccess?: (project: Project) => void
  onError?: (error: unknown) => void
}

// Form tên + mô tả dùng chung cho tạo mới và sửa. Khi lỗi (kể cả xung đột version) nội dung gõ dở không bị xóa.
export function ProjectForm({
  action,
  idPrefix,
  submitLabel,
  pendingLabel,
  initial = { name: '', description: '' },
  submit,
  onSuccess,
  onError,
}: ProjectFormProps) {
  const [pending, setPending] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  // Cờ đổi ngay lập tức để bấm nhanh nhiều lần chỉ gửi một request.
  const inFlight = useRef(false)

  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors },
  } = useForm<ProjectFormInput, unknown, ProjectFormOutput>({
    resolver: zodResolver(projectFormSchema),
    defaultValues: initial,
  })

  async function onValid(values: ProjectFormOutput) {
    if (inFlight.current) return
    inFlight.current = true
    setPending(true)
    setFormError(null)
    try {
      const project = await submit(values)
      // Tạo mới: xóa form. Sửa: hiện đúng dữ liệu server đã lưu (tên đã trim).
      reset(action === 'update' ? { name: project.name, description: project.description } : { name: '', description: '' })
      onSuccess?.(project)
    } catch (error) {
      onError?.(error)
      if (isApiError(error, 'VALIDATION_ERROR')) {
        const field = error.fields.find(item => item.path === 'name' || item.path === 'description')
        if (field) {
          setError(field.path as 'name' | 'description', { message: field.message })
          return
        }
      }
      setFormError(describeProjectError(error, action))
    } finally {
      inFlight.current = false
      setPending(false)
    }
  }

  const descriptionId = `${idPrefix}-description`
  const descriptionError = errors.description?.message

  return (
    <form noValidate className="space-y-3" aria-busy={pending} onSubmit={handleSubmit(onValid)}>
      <TextField
        id={`${idPrefix}-name`}
        label="Tên dự án"
        autoComplete="off"
        error={errors.name?.message}
        {...register('name')}
      />
      <div className="space-y-2">
        <Label htmlFor={descriptionId}>Mô tả</Label>
        <textarea
          id={descriptionId}
          rows={4}
          aria-invalid={descriptionError ? true : undefined}
          aria-describedby={descriptionError ? `${descriptionId}-error` : undefined}
          className={cn(
            'w-full min-w-0 rounded-md border border-input bg-transparent px-3 py-2 text-base shadow-xs outline-none md:text-sm dark:bg-input/30',
            'focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50',
            'aria-invalid:border-destructive aria-invalid:ring-destructive/20',
          )}
          {...register('description')}
        />
        {descriptionError && (
          <p id={`${descriptionId}-error`} className="text-sm text-destructive">
            {descriptionError}
          </p>
        )}
      </div>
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
