import { changePasswordBodySchema, emailSchema, loginPasswordSchema, registerPasswordSchema } from '@teamboard/contracts'
import { z } from 'zod'

// Quy tắc theo docs/API.md mục 5; từng field (email, mật khẩu) nằm ở packages/contracts dùng chung với frontend.
// Backend vẫn validate độc lập: không bao giờ tin frontend đã kiểm.

// strictObject: field ngoài danh sách (ví dụ role, id) bị từ chối, không âm thầm nhận.
export const registerBodySchema = z.strictObject({ email: emailSchema, password: registerPasswordSchema })
export const loginBodySchema = z.strictObject({ email: emailSchema, password: loginPasswordSchema })
export { changePasswordBodySchema }

// Logout và các thao tác không có dữ liệu gửi body rỗng {}.
export const emptyBodySchema = z.strictObject({})

export type RegisterBody = z.output<typeof registerBodySchema>
export type ChangePasswordBody = z.output<typeof changePasswordBodySchema>
export type LoginBody = z.output<typeof loginBodySchema>
