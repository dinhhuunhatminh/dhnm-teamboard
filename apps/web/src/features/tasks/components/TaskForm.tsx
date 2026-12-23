import { zodResolver } from '@hookform/resolvers/zod'
import { TASK_STATUSES, type Member } from '@teamboard/contracts'
import { useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { TextField } from '@/features/auth/components/TextField'
import { isApiError } from '@/lib/api/errors'
import { cn } from '@/lib/utils'
import type { Task, TaskBody } from '../api'
import { describeTaskError } from '../errorMessages'
import { STATUS_LABELS } from '../labels'
import { taskFormSchema, type TaskFormInput, type TaskFormOutput } from '../schemas'

const SELECT_CLASS =
  'h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none dark:bg-input/30'

type TaskFormProps = {
  action: 'create' | 'update'
  idPrefix: string
  submitLabel: string
  pendingLabel: string
  initial?: TaskFormInput
  // Người có thể được giao (không phải viewer). currentAssignee: người đang được giao dù đã không còn trong danh sách.
  members: Member[]
  currentAssignee?: Task['assignee']
  // Gọi API; ném lỗi nếu thất bại. Form lo phần hiển thị lỗi và GIỮ nguyên nội dung người dùng đã nhập.
  submit: (body: TaskBody) => Promise<Task>
  onSuccess?: (task: Task) => void
  onError?: (error: unknown) => void
}

export const EMPTY_TASK_FORM: TaskFormInput = { title: '', description: '', status: 'todo', assigneeUserId: '', dueDate: '' }

export function taskToForm(task: Task): TaskFormInput {
  return {
    title: task.title,
    description: task.description,
    status: task.status,
    assigneeUserId: task.assignee?.id ?? '',
    dueDate: task.dueDate ?? '',
  }
}

// Form dùng chung cho tạo mới và sửa. Khi lỗi (kể cả xung đột version) nội dung gõ dở không bị xóa.
export function TaskForm({
  action,
  idPrefix,
  submitLabel,
  pendingLabel,
  initial = EMPTY_TASK_FORM,
  members,
  currentAssignee,
  submit,
  onSuccess,
  onError,
}: TaskFormProps) {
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
  } = useForm<TaskFormInput, unknown, TaskFormOutput>({
    resolver: zodResolver(taskFormSchema),
    defaultValues: initial,
  })

  async function onValid(values: TaskFormOutput) {
    if (inFlight.current) return
    inFlight.current = true
    setPending(true)
    setFormError(null)
    try {
      const task = await submit({
        title: values.title,
        description: values.description,
        status: values.status,
        assigneeUserId: values.assigneeUserId === '' ? null : values.assigneeUserId,
        dueDate: values.dueDate === '' ? null : values.dueDate,
      })
      // Tạo mới: xóa form. Sửa: hiện đúng dữ liệu server đã lưu (tiêu đề đã trim).
      reset(action === 'update' ? taskToForm(task) : EMPTY_TASK_FORM)
      onSuccess?.(task)
    } catch (error) {
      onError?.(error)
      if (isApiError(error, 'VALIDATION_ERROR')) {
        const field = error.fields.find(item => item.path in EMPTY_TASK_FORM || item.path === 'assigneeUserId')
        if (field) {
          setError(field.path as keyof TaskFormInput, { message: field.message })
          return
        }
      }
      setFormError(describeTaskError(error, action))
    } finally {
      inFlight.current = false
      setPending(false)
    }
  }

  const descriptionId = `${idPrefix}-description`
  const descriptionError = errors.description?.message
  // Người đang được giao nhưng đã không còn trong danh sách vẫn phải hiện đúng, không để ô chọn rơi về "Chưa giao".
  const showCurrent = currentAssignee && !members.some(member => member.user.id === currentAssignee.id)

  return (
    <form noValidate className="space-y-3" aria-busy={pending} onSubmit={handleSubmit(onValid)}>
      <TextField
        id={`${idPrefix}-title`}
        label="Tiêu đề công việc"
        autoComplete="off"
        error={errors.title?.message}
        {...register('title')}
      />
      <div className="space-y-2">
        <Label htmlFor={descriptionId}>Mô tả công việc</Label>
        <textarea
          id={descriptionId}
          rows={3}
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
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-status`}>Trạng thái công việc</Label>
          <select id={`${idPrefix}-status`} className={SELECT_CLASS} {...register('status')}>
            {TASK_STATUSES.map(status => (
              <option key={status} value={status}>{STATUS_LABELS[status]}</option>
            ))}
          </select>
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-assignee`}>Người được giao</Label>
          <select id={`${idPrefix}-assignee`} className={SELECT_CLASS} {...register('assigneeUserId')}>
            <option value="">Chưa giao</option>
            {showCurrent && <option value={currentAssignee.id}>{currentAssignee.email}</option>}
            {members.map(member => (
              <option key={member.user.id} value={member.user.id}>{member.user.email}</option>
            ))}
          </select>
          {errors.assigneeUserId?.message && (
            <p className="text-sm text-destructive">{errors.assigneeUserId.message}</p>
          )}
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-due`}>Hạn hoàn thành</Label>
          <Input
            id={`${idPrefix}-due`}
            type="date"
            aria-invalid={errors.dueDate?.message ? true : undefined}
            {...register('dueDate')}
          />
          {errors.dueDate?.message && <p className="text-sm text-destructive">{errors.dueDate.message}</p>}
        </div>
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
