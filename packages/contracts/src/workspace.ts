import { z } from 'zod'
import type { WorkspaceRole } from './roles.js'
import { codePoints } from './text.js'

// Tên workspace: trim, 1–100 (docs/API.md mục 5). Trim của JavaScript rộng hơn btrim của PostgreSQL (cả tab,
// xuống dòng, NBSP), nên chuỗi qua được schema này chắc chắn cũng qua CHECK workspaces_name_trimmed của database.
export const workspaceNameSchema = z
  .string('Vui lòng nhập tên nhóm.')
  .trim()
  .refine(value => codePoints(value) >= 1, 'Vui lòng nhập tên nhóm.')
  .refine(value => codePoints(value) <= 100, 'Tên nhóm tối đa 100 ký tự.')

// Hình dạng công khai theo docs/API.md mục 3. role luôn là role của NGƯỜI ĐANG GỌI trong nhóm đó.
export type Workspace = {
  id: string
  name: string
  role: WorkspaceRole
  archivedAt: string | null
  createdAt: string
  updatedAt: string
}
