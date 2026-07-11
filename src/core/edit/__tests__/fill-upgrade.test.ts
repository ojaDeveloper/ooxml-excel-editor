import { describe, it, expect } from 'vitest'
import { offsetFormulaRefs } from '../../formula/refs'
import { generateSeries } from '../autofill'

describe('offsetFormulaRefs — 填充公式相对引用偏移(1.16.0)', () => {
  it('相对引用按偏移移动(向下 +1 行)', () => {
    expect(offsetFormulaRefs('=A1', 1, 0)).toBe('=A2')
    expect(offsetFormulaRefs('=A1+B1', 1, 0)).toBe('=A2+B2')
  })
  it('向右 +1 列', () => {
    expect(offsetFormulaRefs('=A1', 0, 1)).toBe('=B1')
  })
  it('绝对 $ 分量不动', () => {
    expect(offsetFormulaRefs('=A1+$B$2', 1, 0)).toBe('=A2+$B$2')
    expect(offsetFormulaRefs('=$A1', 0, 1)).toBe('=$A1') // 列绝对
    expect(offsetFormulaRefs('=A$1', 1, 0)).toBe('=A$1') // 行绝对
  })
  it('区域引用两端都偏移', () => {
    expect(offsetFormulaRefs('=SUM(A1:A3)', 1, 0)).toBe('=SUM(A2:A4)')
  })
  it('越界 → #REF!', () => {
    expect(offsetFormulaRefs('=A1', -1, 0)).toBe('=#REF!')
  })
  it('跨表相对引用也偏移(同 Excel 填充)', () => {
    expect(offsetFormulaRefs('=Sheet2!A1', 1, 0)).toBe('=Sheet2!A2')
  })
  it('字符串字面量 / 函数名不动', () => {
    expect(offsetFormulaRefs('="A1"', 1, 0)).toBe('="A1"')
    expect(offsetFormulaRefs('=SUM(A1)', 1, 0)).toBe('=SUM(A2)')
  })
  it('零偏移原样返回', () => {
    expect(offsetFormulaRefs('=A1+B2', 0, 0)).toBe('=A1+B2')
  })
})

describe('generateSeries — 序列引擎(1.16.0)', () => {
  it('等差', () => {
    expect(generateSeries(1, 3, { type: 'linear', step: 2 })).toEqual([3, 5, 7])
  })
  it('等比', () => {
    expect(generateSeries(2, 3, { type: 'growth', step: 2 })).toEqual([4, 8, 16])
  })
  it('等差 + 终止值截断', () => {
    expect(generateSeries(1, 10, { type: 'linear', step: 2, stop: 6 })).toEqual([3, 5])
  })
  it('负步长 + 终止值', () => {
    expect(generateSeries(10, 10, { type: 'linear', step: -3, stop: 3 })).toEqual([7, 4])
  })
  it('日期 · 日', () => {
    const r = generateSeries(new Date(Date.UTC(2026, 0, 1)), 2, { type: 'date', step: 1, dateUnit: 'day' }) as Date[]
    expect(r[0].getUTCDate()).toBe(2)
    expect(r[1].getUTCDate()).toBe(3)
  })
  it('日期 · 月', () => {
    const r = generateSeries(new Date(2026, 0, 15), 2, { type: 'date', step: 1, dateUnit: 'month' }) as Date[]
    expect(r[0].getMonth()).toBe(1) // 二月
    expect(r[1].getMonth()).toBe(2) // 三月
  })
})
