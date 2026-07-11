import { describe, it, expect } from 'vitest'
import { detectHeaderFreezeRows } from '../freeze-header'
import { makeSheet } from '../../__tests__/helpers'
import type { CellModel, SheetModel } from '../types'
import { cellKey } from '../types'

function put(sheet: SheetModel, r: number, c: number, raw: unknown) {
  sheet.cells.set(cellKey(r, c), { row: r, col: c, type: 'string', raw, styleId: 0 } as CellModel)
}

describe('detectHeaderFreezeRows(智能冻结表头)', () => {
  it('标题行(合并,仅 A1 有值)+ 表头行(5 列满)+ 数据 → 冻前 2 行', () => {
    const s = makeSheet({ dimension: { rows: 8, cols: 5 } })
    put(s, 0, 0, '2026 年度销售汇总') // 标题(合并,模型里仅 A1)
    for (let c = 0; c < 5; c++) put(s, 1, c, ['产品', '单价', '数量', '金额', '增长率'][c]) // 表头满
    for (let r = 2; r < 6; r++) for (let c = 0; c < 5; c++) put(s, r, c, 'd') // 数据满
    expect(detectHeaderFreezeRows(s)).toBe(2)
  })

  it('表头即首行(无标题)→ 冻 1 行', () => {
    const s = makeSheet({ dimension: { rows: 6, cols: 3 } })
    for (let c = 0; c < 3; c++) put(s, 0, c, 'H' + c)
    for (let r = 1; r < 4; r++) for (let c = 0; c < 3; c++) put(s, r, c, 'd')
    expect(detectHeaderFreezeRows(s)).toBe(1)
  })

  it('空表 → 兜底冻 1 行', () => {
    const s = makeSheet({ dimension: { rows: 5, cols: 4 } })
    expect(detectHeaderFreezeRows(s)).toBe(1)
  })

  it('整宽合并标题行(覆盖格在模型里也非空)不误判为满行 → 仍冻前 2 行', () => {
    const s = makeSheet({ dimension: { rows: 8, cols: 5 }, merges: [{ top: 0, left: 0, bottom: 0, right: 4 }] })
    for (let c = 0; c < 5; c++) put(s, 0, c, c === 0 ? '销售汇总' : '') // 合并标题:覆盖格 B1-E1 也存在(模拟解析实况)
    for (let c = 0; c < 5; c++) put(s, 1, c, 'H' + c) // 表头满
    for (let r = 2; r < 6; r++) for (let c = 0; c < 5; c++) put(s, r, c, 'd')
    expect(detectHeaderFreezeRows(s)).toBe(2) // 合并覆盖格被排除,标题行 fill=1 < 表头 5
  })

  it('多行标题(前 2 行都稀疏)+ 满表头在第 3 行 → 冻前 3 行', () => {
    const s = makeSheet({ dimension: { rows: 8, cols: 4 } })
    put(s, 0, 0, '公司报表') // 标题1
    put(s, 1, 0, '2026 Q1') // 标题2(稀疏)
    for (let c = 0; c < 4; c++) put(s, 2, c, 'H' + c) // 表头满(4 列)
    for (let r = 3; r < 6; r++) for (let c = 0; c < 4; c++) put(s, r, c, 'd')
    expect(detectHeaderFreezeRows(s)).toBe(3)
  })
})
