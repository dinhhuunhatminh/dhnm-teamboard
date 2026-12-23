import type { Db } from '../../db/client.js'
import type { NotificationType } from '../../db/schema/index.js'
import type { Tx } from '../../db/transaction.js'
import { ApiError } from '../../lib/api-error.js'
import { findMembershipRole } from '../workspaces/workspaces.repository.js'
import { countUnread, insertNotifications, listNotifications, markAllRead, markRead } from './notifications.repository.js'

// Tạo thông báo ngay TRONG transaction của thao tác gây ra nó: thao tác thất bại thì không có thông báo ma, thao tác
// thành công thì chắc chắn có. Không bao giờ báo cho chính người thực hiện; mỗi người nhận một lần cho mỗi sự kiện;
// người không còn là thành viên của nhóm bị bỏ qua.
export async function notify(
  tx: Tx,
  input: {
    type: NotificationType
    actorId: string
    workspaceId: string
    taskId: string
    recipientIds: (string | null | undefined)[]
  },
): Promise<void> {
  const unique = [...new Set(input.recipientIds.filter((id): id is string => Boolean(id) && id !== input.actorId))]
  const recipients: string[] = []
  for (const id of unique) if (await findMembershipRole(tx, input.workspaceId, id)) recipients.push(id)
  await insertNotifications(
    tx,
    recipients.map(recipientId => ({
      recipientId,
      actorId: input.actorId,
      workspaceId: input.workspaceId,
      taskId: input.taskId,
      type: input.type,
    })),
  )
}

export const listMyNotifications = (db: Db, input: { userId: string; unreadOnly: boolean; page: number; limit: number }) =>
  listNotifications(db, input)

export const getUnreadCount = (db: Db, userId: string) => countUnread(db, userId)

export async function markNotificationRead(db: Db, userId: string, id: string): Promise<void> {
  // Không phải của mình / không tồn tại / nhóm không còn hiển thị: cùng một 404.
  if (!(await markRead(db, userId, id))) throw new ApiError('NOT_FOUND')
}

export const markAllNotificationsRead = (db: Db, userId: string) => markAllRead(db, userId)
