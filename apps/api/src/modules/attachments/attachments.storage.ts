import { mkdir, rm, stat, writeFile } from 'node:fs/promises'
import { createReadStream, type ReadStream } from 'node:fs'
import path from 'node:path'
import type { AttachmentContentType } from '@teamboard/contracts'

// Lưu nội dung tệp trên đĩa. Tên tệp trên đĩa luôn là UUID do máy chủ sinh (đã qua schema), không bao giờ là tên người
// dùng đặt, nên không thể thoát khỏi thư mục lưu trữ. Kiểm lại định dạng UUID ở đây để hàm an toàn kể cả khi bị gọi sai.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function filePathOf(dir: string, id: string): string {
  if (!UUID.test(id)) throw new Error('attachment id không hợp lệ')
  return path.join(dir, id)
}

export async function saveFile(dir: string, id: string, data: Buffer): Promise<void> {
  const target = filePathOf(dir, id)
  await mkdir(dir, { recursive: true })
  await writeFile(target, data, { flag: 'wx' })
}

export async function removeFile(dir: string, id: string): Promise<void> {
  await rm(filePathOf(dir, id), { force: true })
}

export async function openFile(dir: string, id: string): Promise<{ stream: ReadStream; size: number } | null> {
  const target = filePathOf(dir, id)
  try {
    const info = await stat(target)
    if (!info.isFile()) return null
    return { stream: createReadStream(target), size: info.size }
  } catch {
    return null
  }
}

// Kiểm "chữ ký" đầu tệp có khớp loại khai báo không: không tin Content-Type do trình duyệt gửi.
export function matchesDeclaredType(type: AttachmentContentType, data: Buffer): boolean {
  const startsWith = (...bytes: number[]) => bytes.every((byte, index) => data[index] === byte)
  switch (type) {
    case 'image/png':
      return startsWith(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)
    case 'image/jpeg':
      return startsWith(0xff, 0xd8, 0xff)
    case 'image/gif':
      return data.subarray(0, 6).toString('latin1') === 'GIF87a' || data.subarray(0, 6).toString('latin1') === 'GIF89a'
    case 'image/webp':
      return data.subarray(0, 4).toString('latin1') === 'RIFF' && data.subarray(8, 12).toString('latin1') === 'WEBP'
    case 'application/pdf':
      return data.subarray(0, 5).toString('latin1') === '%PDF-'
    case 'text/plain': {
      // Văn bản thuần: không có byte NUL và là UTF-8 hợp lệ.
      if (data.includes(0)) return false
      try {
        new TextDecoder('utf-8', { fatal: true }).decode(data)
        return true
      } catch {
        return false
      }
    }
  }
}
