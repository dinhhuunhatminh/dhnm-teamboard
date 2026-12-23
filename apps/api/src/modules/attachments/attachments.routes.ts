import express, { type Router } from 'express'
import { ATTACHMENT_MAX_BYTES } from '@teamboard/contracts'
import type { Db } from '../../db/client.js'
import { parseWith } from '../../lib/validate.js'
import { getAuth } from '../../middleware/session.js'
import { ApiError } from '../../lib/api-error.js'
import { emptyBodySchema, emptyQuerySchema, parseParams, parseQuery } from '../workspaces/workspaces.schemas.js'
import { toAttachment } from './attachments.dto.js'
import { attachmentParamsSchema, attachmentScopeParamsSchema } from './attachments.schemas.js'
import { deleteAttachment, getAttachmentForDownload, listTaskAttachments, uploadAttachment } from './attachments.service.js'
import { openFile } from './attachments.storage.js'

// Tải lên là body nhị phân thô (không multipart, không thêm thư viện): Content-Type là loại tệp, tên tệp ở header
// X-File-Name (đã encodeURIComponent). Origin, marker X-TeamBoard-Client, đăng nhập và CSRF vẫn bắt buộc như mọi thao tác ghi.
const rawBody = express.raw({ type: () => true, limit: ATTACHMENT_MAX_BYTES })

function decodeName(header: string | undefined): string {
  if (!header) return ''
  try {
    return decodeURIComponent(header)
  } catch {
    return ''
  }
}

// Tên tải về: bản ASCII an toàn cho trình duyệt cũ + bản UTF-8 đầy đủ (RFC 5987).
function contentDisposition(fileName: string): string {
  const ascii = fileName.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_')
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName).replace(/['()]/g, escape)}`
}

export function registerAttachmentRoutes(router: Router, db: Db, uploadDir: string): void {
  router.get('/:workspaceId/tasks/:taskId/attachments', async (req, res) => {
    parseQuery(emptyQuerySchema, req.query)
    const { workspaceId, taskId } = parseParams(attachmentScopeParamsSchema, req.params)
    const { user } = getAuth(res)
    const rows = await listTaskAttachments(db, { userId: user.id, workspaceId, taskId })
    res.json({ data: rows.map(toAttachment) })
  })

  router.post('/:workspaceId/tasks/:taskId/attachments', rawBody, async (req, res) => {
    parseQuery(emptyQuerySchema, req.query)
    const { workspaceId, taskId } = parseParams(attachmentScopeParamsSchema, req.params)
    const { user } = getAuth(res)
    const data = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0)
    const contentType = (req.headers['content-type'] ?? '').split(';')[0]!.trim().toLowerCase()
    const fileName = decodeName(req.headers['x-file-name'] as string | undefined)
    const row = await uploadAttachment(db, uploadDir, { userId: user.id, workspaceId, taskId, fileName, contentType, data })
    res.status(201).json({ data: toAttachment(row) })
  })

  router.get('/:workspaceId/tasks/:taskId/attachments/:attachmentId/download', async (req, res) => {
    parseQuery(emptyQuerySchema, req.query)
    const params = parseParams(attachmentParamsSchema, req.params)
    const { user } = getAuth(res)
    const attachment = await getAttachmentForDownload(db, { userId: user.id, ...params })
    const file = await openFile(uploadDir, attachment.id)
    if (!file) throw new ApiError('NOT_FOUND')
    // Luôn tải về (attachment), không bao giờ hiển thị trong trang: tệp người dùng không được chạy trên origin của ứng dụng.
    res.status(200)
    res.setHeader('Content-Type', attachment.contentType)
    res.setHeader('Content-Length', String(file.size))
    res.setHeader('Content-Disposition', contentDisposition(attachment.fileName))
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox")
    file.stream.on('error', () => res.destroy())
    file.stream.pipe(res)
  })

  router.delete('/:workspaceId/tasks/:taskId/attachments/:attachmentId', async (req, res) => {
    const params = parseParams(attachmentParamsSchema, req.params)
    parseWith(emptyBodySchema, req.body)
    const { user } = getAuth(res)
    await deleteAttachment(db, uploadDir, { userId: user.id, ...params })
    res.status(204).end()
  })
}
