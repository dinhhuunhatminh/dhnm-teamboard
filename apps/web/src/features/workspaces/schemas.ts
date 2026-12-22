import { workspaceNameSchema } from '@teamboard/contracts'
import { z } from 'zod'

// Quy tắc tên nhóm (trim, 1–100, đếm theo code point) nằm ở packages/contracts dùng chung với backend.
// Frontend chỉ hỗ trợ nhập liệu; backend vẫn validate độc lập.
export const workspaceFormSchema = z.object({ name: workspaceNameSchema })

export type WorkspaceFormInput = z.input<typeof workspaceFormSchema>
export type WorkspaceFormOutput = z.output<typeof workspaceFormSchema>
