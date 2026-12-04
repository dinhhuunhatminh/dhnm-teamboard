// Đọc giá trị một cookie từ header Cookie. Chỉ cần lấy một cookie theo tên nên không thêm thư viện.
// Trả undefined nếu không có hoặc xuất hiện nhiều lần (mơ hồ thì coi như không có, tránh bị đánh lừa bằng cookie trùng tên).
export function readCookie(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined

  const values: string[] = []
  for (const part of header.split(';')) {
    const index = part.indexOf('=')
    if (index === -1) continue
    if (part.slice(0, index).trim() === name) {
      values.push(part.slice(index + 1).trim())
    }
  }

  return values.length === 1 ? values[0] : undefined
}
