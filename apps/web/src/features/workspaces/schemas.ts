import { z } from 'zod'

// Quy tắc theo docs/API.md mục 5. Frontend chỉ hỗ trợ nhập liệu; backend vẫn validate độc lập.
// Độ dài tính theo Unicode code point để khớp backend và char_length của PostgreSQL.
const codePoints = (value: string) => [...value].length

export const workspaceNameSchema = z
  .string()
  .trim()
  .refine(value => codePoints(value) >= 1, 'Vui lòng nhập tên nhóm.')
  .refine(value => codePoints(value) <= 100, 'Tên nhóm tối đa 100 ký tự.')

export const workspaceFormSchema = z.object({ name: workspaceNameSchema })

export type WorkspaceFormInput = z.input<typeof workspaceFormSchema>
export type WorkspaceFormOutput = z.output<typeof workspaceFormSchema>
