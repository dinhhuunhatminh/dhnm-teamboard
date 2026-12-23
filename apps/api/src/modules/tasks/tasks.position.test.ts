import { describe, expect, it } from 'vitest'
import { bottomPosition, computePosition, MIN_GAP, POSITION_STEP, rebalanced } from './tasks.position.js'

const col = (...positions: number[]) => positions.map((position, i) => ({ id: `t${i}`, position }))

describe('computePosition', () => {
  it('cột trống: đầu cột là vị trí đầu tiên', () => {
    expect(computePosition([], null)).toEqual({ kind: 'ok', position: POSITION_STEP })
  })
  it('đầu cột: nhỏ hơn thẻ đầu', () => {
    expect(computePosition(col(1024, 2048), null)).toEqual({ kind: 'ok', position: 0 })
    expect(computePosition(col(-5), null)).toEqual({ kind: 'ok', position: -5 - POSITION_STEP })
  })
  it('giữa hai thẻ: trung bình cộng', () => {
    expect(computePosition(col(1024, 2048, 3072), 't0')).toEqual({ kind: 'ok', position: 1536 })
    expect(computePosition(col(1024, 2048, 3072), 't1')).toEqual({ kind: 'ok', position: 2560 })
  })
  it('sau thẻ cuối: lớn hơn thẻ cuối', () => {
    expect(computePosition(col(1024, 2048), 't1')).toEqual({ kind: 'ok', position: 2048 + POSITION_STEP })
  })
  it('hai thẻ sát nhau hơn MIN_GAP: yêu cầu đánh số lại', () => {
    expect(computePosition(col(1, 1 + MIN_GAP / 2), 't0')).toEqual({ kind: 'rebalance' })
    expect(computePosition(col(1, 1 + MIN_GAP * 2), 't0').kind).toBe('ok')
  })
  it('thẻ đứng trước không còn trong cột: báo không tìm thấy', () => {
    expect(computePosition(col(1024), 'khong-co')).toEqual({ kind: 'after-not-found' })
    expect(computePosition([], 'khong-co')).toEqual({ kind: 'after-not-found' })
  })
  it('kết quả luôn nằm đúng giữa hai thẻ kề và không trùng ai', () => {
    let column = col(1024, 2048)
    for (let i = 0; i < 20; i += 1) {
      const result = computePosition(column, 't0')
      if (result.kind === 'rebalance') {
        column = rebalanced(column)
        continue
      }
      expect(result.kind).toBe('ok')
      if (result.kind !== 'ok') return
      expect(result.position).toBeGreaterThan(column[0]!.position)
      expect(result.position).toBeLessThan(column[1]!.position)
      column = [column[0]!, { id: `n${i}`, position: result.position }, ...column.slice(1)]
    }
    // Sau khi chèn liên tục vẫn tăng chặt dần.
    const sorted = column.map(item => item.position)
    expect(sorted).toEqual([...sorted].sort((a, b) => a - b))
    expect(new Set(sorted).size).toBe(sorted.length)
  })
})

describe('bottomPosition và rebalanced', () => {
  it('cuối cột hoặc cột trống', () => {
    expect(bottomPosition([])).toBe(POSITION_STEP)
    expect(bottomPosition(col(1024, 5000))).toBe(5000 + POSITION_STEP)
  })
  it('đánh số lại giữ thứ tự và cách đều', () => {
    expect(rebalanced(col(1, 1.0001, 7))).toEqual([
      { id: 't0', position: 1024 },
      { id: 't1', position: 2048 },
      { id: 't2', position: 3072 },
    ])
  })
})
