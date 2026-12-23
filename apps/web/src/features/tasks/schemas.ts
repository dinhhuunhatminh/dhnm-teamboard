import { dueDateSchema, taskDescriptionSchema, taskStatusSchema, taskTitleSchema } from '@teamboard/contracts'
import { z } from 'zod'

// Quy tắc nằm ở packages/contracts dùng chung với backend; frontend chỉ hỗ trợ nhập liệu, backend vẫn validate độc lập.
// Ô chọn người và ô ngày dùng chuỗi rỗng cho "không có"; chuyển thành null khi gửi.
export const taskFormSchema = z.object({
  title: taskTitleSchema,
  description: taskDescriptionSchema,
  status: taskStatusSchema,
  assigneeUserId: z.string(),
  dueDate: z.union([z.literal(''), dueDateSchema]),
})

export type TaskFormInput = z.input<typeof taskFormSchema>
export type TaskFormOutput = z.output<typeof taskFormSchema>
