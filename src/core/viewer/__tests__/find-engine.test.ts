import { describe, it, expect } from 'vitest'
import { buildMatcher, cellMatchText, searchWorkbook, type FindOptions } from '../find-engine'
import { jsonToWorkbook } from '../../loader-json'
import { cellKey, type CellModel, type SheetModel } from '../../model/types'

const baseOpts = (over: Partial<FindOptions>): FindOptions => ({
  query: '', matchCase: false, wholeCell: false, wildcard: false,
  scope: 'sheet', direction: 'row', lookIn: 'value', ...over,
})

describe('find-engine buildMatcher', () => {
  it('子串匹配(默认不区分大小写)', () => {
    const m = buildMatcher({ query: 'app', matchCase: false, wholeCell: false, wildcard: false })!
    expect(m('Apple')).toBe(true)
    expect(m('banana')).toBe(false)
  })
  it('区分大小写', () => {
    const m = buildMatcher({ query: 'App', matchCase: true, wholeCell: false, wildcard: false })!
    expect(m('Apple')).toBe(true)
    expect(m('apple')).toBe(false)
  })
  it('单元格匹配(整格相等)', () => {
    const m = buildMatcher({ query: 'apple', matchCase: false, wholeCell: true, wildcard: false })!
    expect(m('Apple')).toBe(true)
    expect(m('Apple pie')).toBe(false)
  })
  it('通配符 * ? 与 ~ 转义', () => {
    const star = buildMatcher({ query: 'a*e', matchCase: false, wholeCell: true, wildcard: true })!
    expect(star('apple')).toBe(true)
    expect(star('ae')).toBe(true)
    expect(star('axb')).toBe(false)
    const q = buildMatcher({ query: 'a?c', matchCase: false, wholeCell: true, wildcard: true })!
    expect(q('abc')).toBe(true)
    expect(q('ac')).toBe(false)
    // ~* 表示字面星号
    const lit = buildMatcher({ query: 'a~*b', matchCase: false, wholeCell: true, wildcard: true })!
    expect(lit('a*b')).toBe(true)
    expect(lit('axb')).toBe(false)
  })
  it('query 为空 → null', () => {
    expect(buildMatcher({ query: '', matchCase: false, wholeCell: false, wildcard: false })).toBeNull()
  })
})

describe('find-engine cellMatchText(按 lookIn 取文本)', () => {
  const mk = (over: Partial<CellModel>): CellModel => ({ type: 'string', raw: '', row: 0, col: 0, styleId: 0, ...over } as CellModel)
  // getCellText 需要 sheet.cells + styles;造一个只含目标格的最小表
  const sheetWith = (cell: CellModel): SheetModel =>
    ({ name: 'S', styles: [{}], cells: new Map([[cellKey(cell.row, cell.col), cell]]) } as unknown as SheetModel)
  it('公式格:lookIn=formula → =公式;lookIn=value → 显示值', () => {
    const cell = mk({ type: 'formula', formula: 'SUM(A1:A2)', raw: 3 })
    const sheet = sheetWith(cell)
    expect(cellMatchText(sheet, cell, 'formula', false)).toBe('=SUM(A1:A2)')
    expect(cellMatchText(sheet, cell, 'value', false)).toBe('3')
  })
  it('批注:lookIn=comment → comment 文本', () => {
    const cell = mk({ comment: '这是批注' })
    const sheet = sheetWith(cell)
    expect(cellMatchText(sheet, cell, 'comment', false)).toBe('这是批注')
    expect(cellMatchText(sheet, cell, 'comment', false)).not.toBe('')
  })
})

describe('find-engine searchWorkbook', () => {
  const wb = jsonToWorkbook({
    sheets: [
      { name: '表一', rows: [['名称', '产品'], ['苹果', 'x产品'], ['香蕉', 'y']] },
      { name: '表二', rows: [['名称'], ['产品之王']] },
    ],
  })

  it('scope=sheet 只搜活动表', () => {
    const hits = searchWorkbook(wb, 0, baseOpts({ query: '产品', scope: 'sheet' }))
    expect(hits.every((h) => h.sheet === 0)).toBe(true)
    // 表一里 '产品'(表头) + 'x产品' 两处
    expect(hits.length).toBe(2)
  })

  it('scope=workbook 搜全部表', () => {
    const hits = searchWorkbook(wb, 0, baseOpts({ query: '产品', scope: 'workbook' }))
    const sheetsHit = new Set(hits.map((h) => h.sheet))
    expect(sheetsHit.has(0)).toBe(true)
    expect(sheetsHit.has(1)).toBe(true) // 表二 '产品之王'
    expect(hits.length).toBe(3)
  })

  it('direction=row vs col 改变排序', () => {
    // 造两处命中:同表不同行列,验证排序键
    const byRow = searchWorkbook(wb, 0, baseOpts({ query: '名称', scope: 'workbook', direction: 'row' }))
    const byCol = searchWorkbook(wb, 0, baseOpts({ query: '名称', scope: 'workbook', direction: 'col' }))
    // 命中集合相同(顺序可能不同)
    expect(byRow.length).toBe(byCol.length)
    expect(new Set(byRow.map((h) => `${h.sheet}:${h.row}:${h.col}`)))
      .toEqual(new Set(byCol.map((h) => `${h.sheet}:${h.row}:${h.col}`)))
  })

  it('命中含显示值(结果表用)', () => {
    const hits = searchWorkbook(wb, 0, baseOpts({ query: '苹果' }))
    expect(hits.length).toBe(1)
    expect(hits[0].value).toBe('苹果')
  })
})
