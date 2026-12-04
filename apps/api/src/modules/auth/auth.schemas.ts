import { z } from 'zod'

// Quy tắc theo docs/API.md mục 5. Backend validate độc lập với frontend.
// Thông báo do schema đặt sẵn bằng tiếng Việt và không chứa giá trị người dùng nhập.

// Độ dài tính theo Unicode code point (một emoji = 1), khớp cách đếm của PostgreSQL char_length.
const codePoints = (value: string) => [...value].length

const email = z
  .string('Vui lòng nhập email.')
  .trim()
  .toLowerCase()
  .min(1, 'Vui lòng nhập email.')
  .max(254, 'Email tối đa 254 ký tự.')
  .pipe(z.email('Email không đúng định dạng.'))

// Mật khẩu KHÔNG trim: khoảng trắng đầu/cuối là một phần của mật khẩu.
const registerPassword = z
  .string('Vui lòng nhập mật khẩu.')
  .refine(value => codePoints(value) >= 8, 'Mật khẩu cần ít nhất 8 ký tự.')
  .refine(value => codePoints(value) <= 128, 'Mật khẩu tối đa 128 ký tự.')

const loginPassword = z
  .string('Vui lòng nhập mật khẩu.')
  .refine(value => codePoints(value) >= 1, 'Vui lòng nhập mật khẩu.')
  .refine(value => codePoints(value) <= 128, 'Mật khẩu tối đa 128 ký tự.')

// strictObject: field ngoài danh sách (ví dụ role, id) bị từ chối, không âm thầm nhận.
export const registerBodySchema = z.strictObject({ email, password: registerPassword })
export const loginBodySchema = z.strictObject({ email, password: loginPassword })
// Logout và các thao tác không có dữ liệu gửi body rỗng {}.
export const emptyBodySchema = z.strictObject({})

export type RegisterBody = z.output<typeof registerBodySchema>
export type LoginBody = z.output<typeof loginBodySchema>
