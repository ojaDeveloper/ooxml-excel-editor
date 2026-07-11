import { describe, it, expect } from 'vitest'
import { buildCellSnapshot } from '../snapshot'
import { makeSheet, makeStyle } from '../../__tests__/helpers'
import type { CellModel } from '../types'
import { cellKey } from '../types'

/**
 * CellSnapshot.editText —— 内联编辑器 / 公式栏播种用的"可编辑串",区别于 text(格式化显示文本)。
 * 修复"双击公式格丢公式 / 双击格式化数值变文本"的核心:播种用 editText 而非 text。
 */
describe('buildCellSnapshot.editText(可编辑串)', () => {
  function put(cell: Partial<CellModel> & { row: number; col: number }, styleOver = {}) {
    const sheet = makeSheet({ styles: [makeStyle(styleOver)] })
    sheet.cells.set(cellKey(cell.row, cell.col), { styleId: 0, type: 'string', raw: null, ...cell } as CellModel)
    return sheet
  }

  it('公式格 → "="+formula(而非缓存结果)', () => {
    const sheet = put({ row: 0, col: 0, type: 'formula', formula: 'B3/C3', raw: 0.152 })
    const snap = buildCellSnapshot(sheet, 0, 0, false)
    expect(snap.editText).toBe('=B3/C3')
    // text 仍是显示结果(与渲染一致),两者刻意不同
    expect(snap.text).not.toBe(snap.editText)
  })

  it('带格式数值(货币)→ 原始数字串,而非 ¥ 格式化文本', () => {
    const sheet = put({ row: 0, col: 0, type: 'number', raw: 5999 }, { numFmt: '"¥"#,##0.00' })
    const snap = buildCellSnapshot(sheet, 0, 0, false)
    expect(snap.editText).toBe('5999')
    expect(snap.text).toContain('5,999') // 显示是格式化的
  })

  it('布尔 → TRUE/FALSE', () => {
    const sheet = put({ row: 0, col: 0, type: 'boolean', raw: true })
    expect(buildCellSnapshot(sheet, 0, 0, false).editText).toBe('TRUE')
  })

  it('字符串 → 原文;空格 → 空串', () => {
    const sheet = put({ row: 0, col: 0, type: 'string', raw: 'hello' })
    expect(buildCellSnapshot(sheet, 0, 0, false).editText).toBe('hello')
    expect(buildCellSnapshot(sheet, 9, 9, false).editText).toBe('') // 空格
  })

  it('DISPIMG 内嵌图格 → editText 是 =DISPIMG(...)(但该格被 beginEdit 挡在编辑器外,不会展示)', () => {
    const sheet = put({ row: 0, col: 0, type: 'formula', formula: '_xlfn.DISPIMG("ID_x",1)', raw: null, dispImgId: 'ID_x' })
    expect(buildCellSnapshot(sheet, 0, 0, false).editText).toBe('=_xlfn.DISPIMG("ID_x",1)')
  })
})
