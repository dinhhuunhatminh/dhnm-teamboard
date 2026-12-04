import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import { LoginPage } from './LoginPage'

function setup() {
  render(
    <MemoryRouter>
      <LoginPage />
    </MemoryRouter>,
  )
  return {
    user: userEvent.setup(),
    email: screen.getByLabelText('Email'),
    password: screen.getByLabelText('Mật khẩu'),
    submit: screen.getByRole('button', { name: 'Đăng nhập' }),
  }
}

describe('LoginPage', () => {
  it('báo lỗi khi gửi form trống', async () => {
    const { user, submit } = setup()

    await user.click(submit)

    expect(await screen.findByText('Vui lòng nhập email.')).toBeInTheDocument()
    expect(screen.getByText('Vui lòng nhập mật khẩu.')).toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('từ chối email sai định dạng', async () => {
    const { user, email, password, submit } = setup()

    await user.type(email, 'khong-phai-email')
    await user.type(password, 'x')
    await user.click(submit)

    expect(await screen.findByText('Email không đúng định dạng.')).toBeInTheDocument()
  })

  it('không áp quy tắc 8 ký tự của đăng ký: mật khẩu 1 ký tự vẫn qua validation', async () => {
    const { user, email, password, submit } = setup()

    await user.type(email, 'an@example.com')
    await user.type(password, 'x')
    await user.click(submit)

    expect(await screen.findByRole('status')).toHaveTextContent('Chưa kết nối API')
  })

  it('từ chối mật khẩu dài hơn 128 ký tự', async () => {
    const { user, email, password, submit } = setup()

    await user.type(email, 'an@example.com')
    await user.click(password)
    await user.paste('a'.repeat(129))
    await user.click(submit)

    expect(await screen.findByText('Mật khẩu tối đa 128 ký tự.')).toBeInTheDocument()
  })

  it('ô mật khẩu ẩn ký tự và có liên kết sang đăng ký', () => {
    const { password } = setup()

    expect(password).toHaveAttribute('type', 'password')
    expect(screen.getByRole('link', { name: 'Tạo tài khoản' })).toHaveAttribute('href', '/register')
  })
})
