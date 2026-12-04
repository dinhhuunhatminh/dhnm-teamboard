import { z } from 'zod'

// Quy tắc theo docs/API.md mục 5. Frontend chỉ hỗ trợ nhập liệu; backend vẫn validate độc lập.
const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, 'Vui lòng nhập email.')
  .max(254, 'Email tối đa 254 ký tự.')
  .pipe(z.email('Email không đúng định dạng.'))

export const loginSchema = z.object({
  email: emailSchema,
  // Mật khẩu không trim: khoảng trắng đầu/cuối là một phần của mật khẩu.
  password: z
    .string()
    .min(1, 'Vui lòng nhập mật khẩu.')
    .max(128, 'Mật khẩu tối đa 128 ký tự.'),
})

export const registerSchema = z
  .object({
    email: emailSchema,
    password: z
      .string()
      .min(8, 'Mật khẩu cần ít nhất 8 ký tự.')
      .max(128, 'Mật khẩu tối đa 128 ký tự.'),
    // Chỉ có ở frontend để người dùng nhập lại; không gửi lên API.
    confirmPassword: z.string().min(1, 'Vui lòng nhập lại mật khẩu.'),
  })
  .refine(data => data.password === data.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Mật khẩu nhập lại không khớp.',
  })

export type LoginInput = z.input<typeof loginSchema>
export type LoginOutput = z.output<typeof loginSchema>
export type RegisterInput = z.input<typeof registerSchema>
export type RegisterOutput = z.output<typeof registerSchema>
