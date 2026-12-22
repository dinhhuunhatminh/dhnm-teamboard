import { ASSIGNABLE_ROLES, WORKSPACE_ROLES } from '@teamboard/contracts'
import { z } from 'zod'
import { intString } from './workspaces.schemas.js'

// Danh sách thành viên: lọc theo vai trò (kể cả owner), thứ tự cố định nên không có tham số sắp xếp.
export const listMembersQuerySchema = z.strictObject({
  page: intString('page', 1, 100_000).default(1),
  limit: intString('limit', 1, 100).default(20),
  role: z.enum(WORKSPACE_ROLES, 'role phải là owner, admin, member hoặc viewer.').optional(),
})

export const memberParamsSchema = z.strictObject({
  workspaceId: z.uuid('Mã nhóm không hợp lệ.'),
  userId: z.uuid('Mã người dùng không hợp lệ.'),
})

// 'owner' không nằm trong danh sách: gửi owner là VALIDATION_ERROR, chuyển owner chỉ qua route riêng.
export const changeRoleBodySchema = z.strictObject({
  role: z.enum(ASSIGNABLE_ROLES, 'role phải là admin, member hoặc viewer.'),
})

export const transferOwnerBodySchema = z.strictObject({
  userId: z.uuid('Mã người dùng không hợp lệ.'),
})
