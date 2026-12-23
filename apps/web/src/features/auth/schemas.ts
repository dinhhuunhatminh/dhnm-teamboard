import { emailSchema, loginPasswordSchema, registerPasswordSchema } from '@teamboard/contracts'
import { z } from 'zod'

// Quy tắc theo docs/API.md mục 5; từng field (email, mật khẩu) nằm ở packages/contracts dùng chung với backend.
// Frontend chỉ hỗ trợ nhập liệu; backend vẫn validate độc lập.

export const loginSchema = z.object({
  email: emailSchema,
  password: loginPasswordSchema,
})

export const registerSchema = z
  .object({
    email: emailSchema,
    password: registerPasswordSchema,
    // Chỉ có ở frontend để người dùng nhập lại; không gửi lên API.
    confirmPassword: z.string().min(1, 'Vui lòng nhập lại mật khẩu.'),
  })
  .refine(data => data.password === data.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Mật khẩu nhập lại không khớp.',
  })

// Đổi mật khẩu: mật khẩu mới theo quy tắc đăng ký, phải nhập lại đúng và khác mật khẩu hiện tại.
export const changePasswordFormSchema = z
  .object({
    currentPassword: loginPasswordSchema,
    newPassword: registerPasswordSchema,
    confirmNewPassword: z.string().min(1, 'Vui lòng nhập lại mật khẩu mới.'),
  })
  .refine(data => data.newPassword === data.confirmNewPassword, {
    path: ['confirmNewPassword'],
    message: 'Mật khẩu nhập lại không khớp.',
  })
  .refine(data => data.currentPassword !== data.newPassword, {
    path: ['newPassword'],
    message: 'Mật khẩu mới phải khác mật khẩu hiện tại.',
  })

export type ChangePasswordFormInput = z.input<typeof changePasswordFormSchema>
export type ChangePasswordFormOutput = z.output<typeof changePasswordFormSchema>
export type LoginInput = z.input<typeof loginSchema>
export type LoginOutput = z.output<typeof loginSchema>
export type RegisterInput = z.input<typeof registerSchema>
export type RegisterOutput = z.output<typeof registerSchema>
