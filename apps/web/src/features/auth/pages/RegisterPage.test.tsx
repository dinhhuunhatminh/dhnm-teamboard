import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import { RegisterPage } from './RegisterPage'

function setup() {
  render(
    <MemoryRouter>
      <RegisterPage />
    </MemoryRouter>,
  )
  return {
    user: userEvent.setup(),
    email: screen.getByLabelText('Email'),
    password: screen.getByLabelText(/^Mật khẩu/),
    confirm: screen.getByLabelText('Nhập lại mật khẩu'),
    submit: screen.getByRole('button', { name: 'Tạo tài khoản' }),
  }
}

describe('RegisterPage', () => {
  it('báo lỗi từng field khi gửi form trống', async () => {
    const { user, email, submit } = setup()

    await user.click(submit)

    expect(await screen.findByText('Vui lòng nhập email.')).toBeInTheDocument()
    expect(screen.getByText('Mật khẩu cần ít nhất 8 ký tự.')).toBeInTheDocument()
    expect(screen.getByText('Vui lòng nhập lại mật khẩu.')).toBeInTheDocument()
    expect(email).toHaveAttribute('aria-invalid', 'true')
    expect(email).toHaveAccessibleDescription('Vui lòng nhập email.')
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('từ chối email sai định dạng', async () => {
    const { user, email, password, confirm, submit } = setup()

    await user.type(email, 'abc')
    await user.type(password, 'matkhau123')
    await user.type(confirm, 'matkhau123')
    await user.click(submit)

    expect(await screen.findByText('Email không đúng định dạng.')).toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('từ chối mật khẩu ngắn hơn 8 ký tự', async () => {
    const { user, email, password, confirm, submit } = setup()

    await user.type(email, 'an@example.com')
    await user.type(password, '1234567')
    await user.type(confirm, '1234567')
    await user.click(submit)

    expect(await screen.findByText('Mật khẩu cần ít nhất 8 ký tự.')).toBeInTheDocument()
  })

  it('từ chối mật khẩu nhập lại không khớp', async () => {
    const { user, email, password, confirm, submit } = setup()

    await user.type(email, 'an@example.com')
    await user.type(password, 'matkhau123')
    await user.type(confirm, 'matkhau124')
    await user.click(submit)

    expect(await screen.findByText('Mật khẩu nhập lại không khớp.')).toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('không trim mật khẩu: 8 khoảng trắng vẫn là mật khẩu đủ dài', async () => {
    const { user, email, password, confirm, submit } = setup()

    await user.type(email, 'an@example.com')
    await user.type(password, '        ')
    await user.type(confirm, '        ')
    await user.click(submit)

    expect(await screen.findByRole('status')).toHaveTextContent('Dữ liệu hợp lệ')
  })

  it('chấp nhận dữ liệu hợp lệ, email có khoảng trắng và chữ hoa, rồi xóa thông báo khi sửa', async () => {
    const { user, email, password, confirm, submit } = setup()

    await user.type(email, '  An@Example.com ')
    await user.type(password, 'matkhau123')
    await user.type(confirm, 'matkhau123')
    await user.click(submit)

    expect(await screen.findByRole('status')).toHaveTextContent('Chưa kết nối API')
    expect(screen.queryByText('Email không đúng định dạng.')).not.toBeInTheDocument()

    await user.type(email, 'x')
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('có liên kết sang trang đăng nhập', () => {
    setup()
    expect(screen.getByRole('link', { name: 'Đăng nhập' })).toHaveAttribute('href', '/login')
  })
})
