import { describe, it, expect } from 'vitest'
import { inferFilterColType, resolveDynamicCondition, matchesCondition, type FilterCellValue, type FilterCondition } from '../filter-engine'

const cell = (text: string, num: number | null = null, dateMs: number | null = null): FilterCellValue => ({ text, num, dateMs })

describe('filter-engine 条件筛选', () => {
  it('inferFilterColType:多数派判类型', () => {
    expect(inferFilterColType(['1', '2', '3.5', 'x'])).toBe('number')
    expect(inferFilterColType(['苹果', '香蕉', '橙子'])).toBe('text')
    expect(inferFilterColType(['2024-01-01', '2024-02-01', '2024-03-01'])).toBe('date')
    expect(inferFilterColType(['(空白)', ''])).toBe('text')
  })

  it('数字筛选:各运算符', () => {
    const c = (op: any, a: number, b?: number): FilterCondition => ({ type: 'number', op, a, b })
    expect(matchesCondition(c('gt', 5), cell('7', 7))).toBe(true)
    expect(matchesCondition(c('gt', 5), cell('3', 3))).toBe(false)
    expect(matchesCondition(c('ge', 5), cell('5', 5))).toBe(true)
    expect(matchesCondition(c('between', 1, 10), cell('5', 5))).toBe(true)
    expect(matchesCondition(c('between', 1, 10), cell('20', 20))).toBe(false)
    expect(matchesCondition(c('notBetween', 1, 10), cell('20', 20))).toBe(true)
    expect(matchesCondition(c('eq', 5), cell('x', null))).toBe(false) // 非数值不过
  })

  it('文本筛选:各运算符(不区分大小写)', () => {
    const c = (op: any, s: string): FilterCondition => ({ type: 'text', op, s })
    expect(matchesCondition(c('contains', 'app'), cell('Apple'))).toBe(true)
    expect(matchesCondition(c('notContains', 'app'), cell('Banana'))).toBe(true)
    expect(matchesCondition(c('startsWith', 'ap'), cell('Apple'))).toBe(true)
    expect(matchesCondition(c('endsWith', 'le'), cell('Apple'))).toBe(true)
    expect(matchesCondition(c('eq', 'apple'), cell('Apple'))).toBe(true)
  })

  it('日期筛选:早于/晚于/介于', () => {
    const d = (s: string) => Date.parse(s)
    const c = (op: any, a: number, b?: number): FilterCondition => ({ type: 'date', op, a, b })
    const cv = cell('2024-06-15', null, d('2024-06-15'))
    expect(matchesCondition(c('before', d('2024-07-01')), cv)).toBe(true)
    expect(matchesCondition(c('after', d('2024-06-01')), cv)).toBe(true)
    expect(matchesCondition(c('between', d('2024-06-01'), d('2024-06-30')), cv)).toBe(true)
    expect(matchesCondition(c('between', d('2024-01-01'), d('2024-05-01')), cv)).toBe(false)
  })

  it('前十项:最大 2 项 → 折成 num>=阈值', () => {
    const nums = [10, 50, 30, 90, 70] // 最大2 = 90,70 → 阈值 70
    const resolved = resolveDynamicCondition({ type: 'top10', bottom: false, percent: false, n: 2 }, nums)
    expect(resolved).toMatchObject({ type: 'number', op: 'ge', a: 70 })
    expect(matchesCondition(resolved, cell('90', 90))).toBe(true)
    expect(matchesCondition(resolved, cell('30', 30))).toBe(false)
  })

  it('前十项:最小 2 项 → num<=阈值', () => {
    const nums = [10, 50, 30, 90, 70] // 最小2 = 10,30 → 阈值 30
    const resolved = resolveDynamicCondition({ type: 'top10', bottom: true, percent: false, n: 2 }, nums)
    expect(resolved).toMatchObject({ type: 'number', op: 'le', a: 30 })
    expect(matchesCondition(resolved, cell('10', 10))).toBe(true)
    expect(matchesCondition(resolved, cell('50', 50))).toBe(false)
  })

  it('高于/低于平均值', () => {
    const nums = [10, 20, 30] // avg = 20
    const above = resolveDynamicCondition({ type: 'aboveAvg' }, nums)
    expect(above).toMatchObject({ type: 'number', op: 'gt', a: 20 })
    expect(matchesCondition(above, cell('30', 30))).toBe(true)
    expect(matchesCondition(above, cell('20', 20))).toBe(false)
    const below = resolveDynamicCondition({ type: 'belowAvg' }, nums)
    expect(below).toMatchObject({ type: 'number', op: 'lt', a: 20 })
    expect(matchesCondition(below, cell('10', 10))).toBe(true)
  })

  it('前十项 百分比:top 40% of 5 = 2 项', () => {
    const nums = [10, 50, 30, 90, 70]
    const resolved = resolveDynamicCondition({ type: 'top10', bottom: false, percent: true, n: 40 }, nums)
    expect(resolved).toMatchObject({ type: 'number', op: 'ge', a: 70 }) // ceil(0.4*5)=2 → 阈值第2大=70
  })
})
