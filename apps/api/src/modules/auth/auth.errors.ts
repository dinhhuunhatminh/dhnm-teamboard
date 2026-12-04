// Email đã có tài khoản. Service sẽ đổi thành HTTP 409 EMAIL_TAKEN (docs/API.md mục 4).
export class EmailTakenError extends Error {
  constructor() {
    super('Email đã được đăng ký')
    this.name = 'EmailTakenError'
  }
}
