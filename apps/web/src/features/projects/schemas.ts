import { projectDescriptionSchema, projectNameSchema } from '@teamboard/contracts'
import { z } from 'zod'

// Quy tắc nằm ở packages/contracts dùng chung với backend; frontend chỉ hỗ trợ nhập liệu, backend vẫn validate độc lập.
export const projectFormSchema = z.object({ name: projectNameSchema, description: projectDescriptionSchema })

export type ProjectFormInput = z.input<typeof projectFormSchema>
export type ProjectFormOutput = z.output<typeof projectFormSchema>
