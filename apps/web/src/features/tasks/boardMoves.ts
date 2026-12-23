import type { Task, TaskStatus } from './api'

// Tính toán thuần cho bảng Kanban (không đụng React/mạng) để dễ kiểm chứng.
export type Columns = Record<TaskStatus, Task[]>

export type MoveTarget = { status: TaskStatus; afterTaskId: string | null }

// Đưa thẻ `taskId` tới vị trí `index` (0 = đầu cột) của cột `status`, tính trên cột SAU KHI đã bỏ thẻ đó ra.
// afterTaskId là thẻ đứng ngay trước vị trí mới (null = đầu cột).
export function targetAtIndex(columns: Columns, taskId: string, status: TaskStatus, index: number): MoveTarget {
  const others = columns[status].filter(task => task.id !== taskId)
  const clamped = Math.max(0, Math.min(index, others.length))
  return { status, afterTaskId: clamped === 0 ? null : others[clamped - 1]!.id }
}

export function findTask(columns: Columns, taskId: string): { task: Task; status: TaskStatus; index: number } | null {
  for (const status of Object.keys(columns) as TaskStatus[]) {
    const index = columns[status].findIndex(task => task.id === taskId)
    if (index !== -1) return { task: columns[status][index]!, status, index }
  }
  return null
}

// Nút "Lên trên": đổi chỗ với thẻ ngay trên. null nếu đã ở đầu cột.
export function targetUp(columns: Columns, taskId: string): MoveTarget | null {
  const found = findTask(columns, taskId)
  if (!found || found.index === 0) return null
  return targetAtIndex(columns, taskId, found.status, found.index - 1)
}

// Nút "Xuống dưới": đổi chỗ với thẻ ngay dưới. null nếu đã ở cuối cột.
export function targetDown(columns: Columns, taskId: string): MoveTarget | null {
  const found = findTask(columns, taskId)
  if (!found || found.index === columns[found.status].length - 1) return null
  return targetAtIndex(columns, taskId, found.status, found.index + 1)
}

// Chuyển sang cột khác: xuống cuối cột đích.
export function targetToColumn(columns: Columns, taskId: string, status: TaskStatus): MoveTarget {
  return targetAtIndex(columns, taskId, status, Number.MAX_SAFE_INTEGER)
}

// Cập nhật tạm trên giao diện trước khi server trả lời. Version +1 như server sẽ làm, để lần kéo kế tiếp gửi đúng.
export function applyMove(columns: Columns, taskId: string, target: MoveTarget): Columns {
  const found = findTask(columns, taskId)
  if (!found) return columns
  const moved: Task = { ...found.task, status: target.status, version: found.task.version + 1 }
  const next: Columns = {
    todo: columns.todo.filter(task => task.id !== taskId),
    in_progress: columns.in_progress.filter(task => task.id !== taskId),
    done: columns.done.filter(task => task.id !== taskId),
  }
  const column = next[target.status]
  const at = target.afterTaskId === null ? 0 : column.findIndex(task => task.id === target.afterTaskId) + 1
  // Điểm neo không còn trong cột: không đoán, để server quyết định (giao diện sẽ được tải lại).
  if (target.afterTaskId !== null && at === 0) return columns
  next[target.status] = [...column.slice(0, at), moved, ...column.slice(at)]
  return next
}
