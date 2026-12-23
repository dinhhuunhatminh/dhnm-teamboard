// Tính thứ tự của một thẻ khi kéo thả trong cột Kanban. Hàm thuần: không đụng database, dễ kiểm chứng.
// Cột = các thẻ đang hoạt động cùng project và status, KHÔNG gồm thẻ đang di chuyển, đã sắp xếp tăng dần.
export const POSITION_STEP = 1024
// Hai thẻ sát nhau hơn mức này thì đánh số lại cả cột trước khi chèn giữa (double mất chính xác nếu chia đôi mãi).
export const MIN_GAP = 1e-3

export type ColumnItem = { id: string; position: number }

export type PositionResult =
  | { kind: 'ok'; position: number }
  | { kind: 'rebalance' }
  // Thẻ đứng trước được chỉ định không còn nằm trong cột (người khác vừa chuyển nó đi).
  | { kind: 'after-not-found' }

export function computePosition(column: ColumnItem[], afterId: string | null): PositionResult {
  if (afterId === null) {
    // Đầu cột: nhỏ hơn thẻ đầu tiên, hoặc vị trí đầu tiên nếu cột trống.
    const first = column[0]
    return { kind: 'ok', position: first ? first.position - POSITION_STEP : POSITION_STEP }
  }
  const index = column.findIndex(item => item.id === afterId)
  if (index === -1) return { kind: 'after-not-found' }
  const previous = column[index]!
  const next = column[index + 1]
  // Cuối cột: lớn hơn thẻ cuối.
  if (!next) return { kind: 'ok', position: previous.position + POSITION_STEP }
  if (next.position - previous.position < MIN_GAP) return { kind: 'rebalance' }
  return { kind: 'ok', position: (previous.position + next.position) / 2 }
}

// Vị trí cuối cột (thẻ mới tạo, hoặc thẻ đổi trạng thái bằng form sửa).
export function bottomPosition(column: ColumnItem[]): number {
  const last = column.at(-1)
  return last ? last.position + POSITION_STEP : POSITION_STEP
}

// Đánh số lại cả cột: 1024, 2048, ... giữ nguyên thứ tự.
export function rebalanced(column: ColumnItem[]): ColumnItem[] {
  return column.map((item, index) => ({ id: item.id, position: (index + 1) * POSITION_STEP }))
}
