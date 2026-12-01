import { describe, it, expect } from 'vitest'
import { GridMetrics, colIndexToLetters } from '../grid-metrics'
import { makeSheet } from '../../__tests__/helpers'

describe('colIndexToLetters', () => {
  it('单字母 / 进位 / 多字母', () => {
    expect(colIndexToLetters(0)).toBe('A')
    expect(colIndexToLetters(25)).toBe('Z')
    expect(colIndexToLetters(26)).toBe('AA')
    expect(colIndexToLetters(27)).toBe('AB')
    expect(colIndexToLetters(701)).toBe('ZZ')
    expect(colIndexToLetters(702)).toBe('AAA')
  })
})

describe('GridMetrics 表头显隐(视图「行号列标」)', () => {
  it('默认显示表头:rowHeaderWidth/colHeaderHeight > 0', () => {
    const m = new GridMetrics(makeSheet({ dimension: { rows: 10, cols: 5 } }))
    expect(m.rowHeaderWidth).toBeGreaterThan(0)
    expect(m.colHeaderHeight).toBeGreaterThan(0)
  })
  it('showHeaders=false:表头尺寸归 0(网格从 0,0 起,命中/布局单一源于 metrics)', () => {
    const m = new GridMetrics(makeSheet({ dimension: { rows: 10, cols: 5 } }), 1, 0, 0, false)
    expect(m.rowHeaderWidth).toBe(0)
    expect(m.colHeaderHeight).toBe(0)
    // 列/行几何本身(相对网格原点)不受表头影响
    expect(m.colLeft(1)).toBe(64)
    expect(m.rowTop(3)).toBe(60)
  })
})

describe('GridMetrics 几何', () => {
  const m = new GridMetrics(makeSheet({ dimension: { rows: 10, cols: 5 } }))

  it('列左边缘累计(默认列宽 64)', () => {
    expect(m.colLeft(0)).toBe(0)
    expect(m.colLeft(1)).toBe(64)
    expect(m.colLeft(5)).toBe(320) // 数据右边界
  })

  it('超出数据范围按默认列宽外推', () => {
    expect(m.colLeft(7)).toBe(320 + 2 * 64) // 模拟无限网格
  })

  it('坐标→列(含外推)', () => {
    expect(m.colAt(0)).toBe(0)
    expect(m.colAt(70)).toBe(1)
    expect(m.colAt(319)).toBe(4)
    expect(m.colAt(400)).toBe(5 + Math.floor((400 - 320) / 64)) // 数据外
  })

  it('行高换算与坐标→行(默认 20)', () => {
    expect(m.rowTop(3)).toBe(60)
    expect(m.rowAt(50)).toBe(2)
  })

  it('网格线区间可超出数据范围(铺满视口)', () => {
    const [c0, c1] = m.gridColRange(0, 1000)
    expect(c0).toBe(0)
    expect(c1).toBeGreaterThan(5) // 超过数据列,铺空网格
  })

  it('缩放: 几何按 zoom 放大', () => {
    const z = new GridMetrics(makeSheet(), 2)
    expect(z.colLeft(1)).toBe(128)
    expect(z.rowTop(1)).toBe(40)
  })
})

describe('GridMetrics 虚拟范围(滚动出空行/列)', () => {
  const sheet = makeSheet({ dimension: { rows: 10, cols: 5 } }) // 默认 64×20
  it('virtualWidth/Height 含外推,而 totalWidth/Height 仍按 dimension 不变', () => {
    const m = new GridMetrics(sheet, 1, 100, 20) // 虚拟 100 行 / 20 列
    expect(m.totalWidth).toBe(320) // 5 列 × 64,不受虚拟影响(导出/数据安全)
    expect(m.totalHeight).toBe(200) // 10 行 × 20
    expect(m.virtualWidth).toBe(20 * 64) // 20 虚拟列
    expect(m.virtualHeight).toBe(100 * 20) // 100 虚拟行
    expect(m.vRows).toBe(100)
    expect(m.vCols).toBe(20)
  })
  it('虚拟数 < dimension 时取 dimension(只增不减)', () => {
    const m = new GridMetrics(sheet, 1, 3, 2)
    expect(m.vRows).toBe(10) // max(dim 10, 虚拟 3)
    expect(m.vCols).toBe(5)
  })
  it('封顶 Excel 上限', () => {
    const m = new GridMetrics(sheet, 1, 9_999_999, 99_999)
    expect(m.vRows).toBe(1048576)
    expect(m.vCols).toBe(16384)
  })
  it('可视区范围夹到虚拟范围(允许画/选空行)', () => {
    const m = new GridMetrics(sheet, 1, 100, 20)
    const [, r1] = m.visibleRowRange(0, 100000) // 视口很高
    expect(r1).toBe(99) // vRows-1,而非 dimension 的 9
  })
})

it('jumps over leading, wide intermediate and trailing zero-height row runs', () => {
  const hidden = { height: 20, hidden: true }
  const rows = new Map(Array.from({ length: 100_000 }, (_, row) => [row, hidden] as const))
  rows.delete(2)
  rows.delete(99_990)
  const m = new GridMetrics(makeSheet({ dimension: { rows: 100_000, cols: 1 }, rows }), 1, 100_010)
  expect([0, 2, 3, 99_990, 99_991, 100_005].map(row => m.nextVisibleRow(row)))
    .toEqual([2, 2, 99_990, 99_990, 100_000, 100_005])
  expect(m.rowTop(99_990)).toBe(20)
})
