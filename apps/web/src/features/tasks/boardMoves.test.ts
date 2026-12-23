import { describe, expect, it } from 'vitest'
import type { Task } from './api'
import { applyMove, findTask, targetAtIndex, targetDown, targetToColumn, targetUp, type Columns } from './boardMoves'

const task = (id: string, status: Task['status'], version = 1) => ({ id, status, version, title: id }) as unknown as Task
const columns = (): Columns => ({
  todo: [task('a', 'todo'), task('b', 'todo'), task('c', 'todo')],
  in_progress: [task('x', 'in_progress')],
  done: [],
})
const ids = (cols: Columns, status: keyof Columns) => cols[status].map(item => item.id)

describe('targetAtIndex', () => {
  it('đầu cột, giữa, cuối; chỉ số ngoài khoảng được kẹp lại', () => {
    expect(targetAtIndex(columns(), 'c', 'todo', 0)).toEqual({ status: 'todo', afterTaskId: null })
    expect(targetAtIndex(columns(), 'c', 'todo', 1)).toEqual({ status: 'todo', afterTaskId: 'a' })
    expect(targetAtIndex(columns(), 'a', 'todo', 99)).toEqual({ status: 'todo', afterTaskId: 'c' })
    expect(targetAtIndex(columns(), 'a', 'todo', -3)).toEqual({ status: 'todo', afterTaskId: null })
  })
  it('tính trên cột đã bỏ thẻ đang kéo ra', () => {
    // Kéo a xuống vị trí 1: cột còn [b, c] → đứng sau b.
    expect(targetAtIndex(columns(), 'a', 'todo', 1)).toEqual({ status: 'todo', afterTaskId: 'b' })
  })
  it('cột đích trống: đầu cột', () => {
    expect(targetAtIndex(columns(), 'a', 'done', 0)).toEqual({ status: 'done', afterTaskId: null })
  })
})

describe('nút Lên / Xuống / chuyển cột', () => {
  it('Lên: đổi chỗ với thẻ trên; thẻ đầu cột thì không có đích', () => {
    expect(targetUp(columns(), 'c')).toEqual({ status: 'todo', afterTaskId: 'a' })
    expect(targetUp(columns(), 'b')).toEqual({ status: 'todo', afterTaskId: null })
    expect(targetUp(columns(), 'a')).toBeNull()
  })
  it('Xuống: đổi chỗ với thẻ dưới; thẻ cuối cột thì không có đích', () => {
    expect(targetDown(columns(), 'a')).toEqual({ status: 'todo', afterTaskId: 'b' })
    expect(targetDown(columns(), 'b')).toEqual({ status: 'todo', afterTaskId: 'c' })
    expect(targetDown(columns(), 'c')).toBeNull()
  })
  it('chuyển cột: xuống cuối cột đích', () => {
    expect(targetToColumn(columns(), 'a', 'in_progress')).toEqual({ status: 'in_progress', afterTaskId: 'x' })
    expect(targetToColumn(columns(), 'a', 'done')).toEqual({ status: 'done', afterTaskId: null })
  })
  it('thẻ không tồn tại: không có đích', () => {
    expect(targetUp(columns(), 'zzz')).toBeNull()
    expect(findTask(columns(), 'zzz')).toBeNull()
  })
})

describe('applyMove (cập nhật tạm)', () => {
  it('đổi chỗ trong cột, tăng version, không đụng cột khác', () => {
    const next = applyMove(columns(), 'c', { status: 'todo', afterTaskId: null })
    expect(ids(next, 'todo')).toEqual(['c', 'a', 'b'])
    expect(next.todo[0]!.version).toBe(2)
    expect(ids(next, 'in_progress')).toEqual(['x'])
  })
  it('sang cột khác: đổi status và chèn đúng chỗ', () => {
    const next = applyMove(columns(), 'a', { status: 'in_progress', afterTaskId: 'x' })
    expect(ids(next, 'todo')).toEqual(['b', 'c'])
    expect(ids(next, 'in_progress')).toEqual(['x', 'a'])
    expect(next.in_progress[1]!.status).toBe('in_progress')
  })
  it('không đổi dữ liệu gốc (bất biến)', () => {
    const before = columns()
    applyMove(before, 'a', { status: 'done', afterTaskId: null })
    expect(ids(before, 'todo')).toEqual(['a', 'b', 'c'])
  })
  it('điểm neo không có trong cột đích hoặc thẻ không tồn tại: giữ nguyên', () => {
    const before = columns()
    expect(applyMove(before, 'a', { status: 'done', afterTaskId: 'khong-co' })).toBe(before)
    expect(applyMove(before, 'zzz', { status: 'done', afterTaskId: null })).toBe(before)
  })
})
