import { z } from 'zod'
import { codePoints } from './text.js'

// Quy tắc theo docs/API.md mục 5. Backend validate độc lập với frontend; frontend chỉ dùng để hỗ trợ nhập liệu.
// Thông báo bằng tiếng Việt do schema đặt sẵn và không chứa giá trị người dùng nhập.

export const emailSchema = z
  .string('Vui lòng nhập email.')
  .trim()
  .toLowerCase()
  .min(1, 'Vui lòng nhập email.')
  .max(254, 'Email tối đa 254 ký tự.')
  .pipe(z.email('Email không đúng định dạng.'))

// Mật khẩu KHÔNG trim: khoảng trắng đầu/cuối là một phần của mật khẩu.
export const registerPasswordSchema = z
  .string('Vui lòng nhập mật khẩu.')
  .refine(value => codePoints(value) >= 8, 'Mật khẩu cần ít nhất 8 ký tự.')
  .refine(value => codePoints(value) <= 128, 'Mật khẩu tối đa 128 ký tự.')

export const loginPasswordSchema = z
  .string('Vui lòng nhập mật khẩu.')
  .refine(value => codePoints(value) >= 1, 'Vui lòng nhập mật khẩu.')
  .refine(value => codePoints(value) <= 128, 'Mật khẩu tối đa 128 ký tự.')

// Đổi mật khẩu (docs/MO-RONG.md mục 4). Mật khẩu mới theo quy tắc đăng ký và phải khác mật khẩu hiện tại.
export const changePasswordBodySchema = z
  .strictObject({ currentPassword: loginPasswordSchema, newPassword: registerPasswordSchema })
  .refine(body => body.currentPassword !== body.newPassword, {
    message: 'Mật khẩu mới phải khác mật khẩu hiện tại.',
    path: ['newPassword'],
  })

// Hình dạng công khai theo docs/API.md mục 3. Không bao giờ có passwordHash, tokenHash hay token cookie.
export type UserPublic = { id: string; email: string; createdAt: string }

// Dữ liệu frontend cần khi khởi động hoặc sau đăng nhập (docs/API.md mục 2). csrfToken chỉ xuất hiện ở đây.
export type SessionBootstrap = { user: UserPublic; csrfToken: string; expiresAt: string }
