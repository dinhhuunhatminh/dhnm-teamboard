import { z } from 'zod'
import { parseWith } from '../../lib/validate.js'

// Quy tắc theo docs/API.md mục 5–6. Đếm độ dài theo Unicode code point để khớp char_length của PostgreSQL.
const codePoints = (value: string) => [...value].length

// Tên workspace: trim, 1–100. Trim của JavaScript rộng hơn btrim của PostgreSQL (cả tab, xuống dòng, NBSP),
// nên chuỗi qua được Zod chắc chắn cũng qua CHECK workspaces_name_trimmed của database.
const workspaceName = z
  .string('Vui lòng nhập tên nhóm.')
  .trim()
  .refine(value => codePoints(value) >= 1, 'Vui lòng nhập tên nhóm.')
  .refine(value => codePoints(value) <= 100, 'Tên nhóm tối đa 100 ký tự.')

// strictObject: field ngoài danh sách (role, id, ownerId...) bị từ chối thay vì âm thầm nhận.
export const createWorkspaceBodySchema = z.strictObject({ name: workspaceName })
export const updateWorkspaceBodySchema = z.strictObject({ name: workspaceName })

export const workspaceParamsSchema = z.strictObject({
  workspaceId: z.uuid('Mã nhóm không hợp lệ.'),
})

// Số nguyên dạng decimal thuần (không số mũ, số thực, số âm, chuỗi rỗng); không coerce kiểu khác.
const intString = (name: string, min: number, max: number) =>
  z
    .string(`${name} phải là số nguyên.`)
    .regex(/^[0-9]{1,9}$/, `${name} phải là số nguyên.`)
    .transform(Number)
    .pipe(z.number().min(min, `${name} phải từ ${min} đến ${max}.`).max(max, `${name} phải từ ${min} đến ${max}.`))

export const listWorkspacesQuerySchema = z.strictObject({
  page: intString('page', 1, 100_000).default(1),
  limit: intString('limit', 1, 100).default(20),
  archive: z.enum(['active', 'archived', 'all'], 'archive phải là active, archived hoặc all.').default('active'),
  // q rỗng sau trim tương đương không tìm kiếm.
  q: z
    .string('q phải là chuỗi.')
    .trim()
    .refine(value => codePoints(value) <= 100, 'q tối đa 100 ký tự.')
    .optional(),
})

// Route không nhận tham số truy vấn nào: mọi khóa lạ đều bị từ chối (docs/API.md mục 1).
export const emptyQuerySchema = z.strictObject({})

export type ListWorkspacesQuery = z.output<typeof listWorkspacesQuerySchema>

// Gói dữ liệu vào một object có tên để đường dẫn lỗi tự mang tiền tố: "query.page", "params.workspaceId"
// (docs/API.md mục 4). Query lặp khóa (?page=1&page=2) thành mảng nên bị schema chuỗi từ chối.
export function parseQuery<T extends z.ZodType>(schema: T, query: unknown): z.output<T> {
  return (parseWith(z.strictObject({ query: schema }), { query }) as { query: z.output<T> }).query
}

export function parseParams<T extends z.ZodType>(schema: T, params: unknown): z.output<T> {
  return (parseWith(z.strictObject({ params: schema }), { params }) as { params: z.output<T> }).params
}

// Body của route không nhận dữ liệu phải là object rỗng {}.
export { emptyBodySchema } from '../auth/auth.schemas.js'
