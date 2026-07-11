import { describe, it, expect } from 'vitest'
import { estimateWorkbookBytes, formatBytes } from '../size-estimate'
import { makeSheet, putNumbers } from '../../__tests__/helpers'
import { cellKey } from '../types'
import type { WorkbookModel, CellModel } from '../types'

function wb(sheets = [makeSheet()]): WorkbookModel {
  return { sheets, activeSheet: 0, themeColors: [], date1904: false } as unknown as WorkbookModel
}

describe('estimateWorkbookBytes — 数据体积估算', () => {
  it('空工作簿 ≥ 0;有单元格后变大', () => {
    const empty = estimateWorkbookBytes(wb())
    const s = makeSheet()
    putNumbers(s, [{ row: 0, col: 0, v: 1 }, { row: 1, col: 0, v: 2 }])
    const withCells = estimateWorkbookBytes(wb([s]))
    expect(withCells).toBeGreaterThan(empty)
  })

  it('字符串单元格按 UTF-16 计入(越长越大)', () => {
    const short = makeSheet()
    short.cells.set(cellKey(0, 0), { row: 0, col: 0, type: 'string', raw: 'ab', styleId: 0 } as CellModel)
    const long = makeSheet()
    long.cells.set(cellKey(0, 0), { row: 0, col: 0, type: 'string', raw: 'a'.repeat(1000), styleId: 0 } as CellModel)
    expect(estimateWorkbookBytes(wb([long]))).toBeGreaterThan(estimateWorkbookBytes(wb([short])) + 1900)
  })

  it('图片字节精确累加(浮动图 + WPS 内嵌图)', () => {
    const s = makeSheet()
    s.images = [{ src: '', bytes: new Uint8Array(5000), mime: 'image/png', from: { col: 0, row: 0, colOffEmu: 0, rowOffEmu: 0 } }] as never
    const model = wb([s])
    ;(model as unknown as { cellImages: Map<string, unknown> }).cellImages = new Map([['id1', { id: 'id1', bytes: new Uint8Array(3000), mime: 'image/png' }]])
    const base = estimateWorkbookBytes(wb([makeSheet()]))
    // 至少多出 5000 + 3000 图片字节
    expect(estimateWorkbookBytes(model)).toBeGreaterThanOrEqual(base + 8000)
  })
})

describe('formatBytes', () => {
  it('B / KB / MB + 边界', () => {
    expect(formatBytes(null)).toBe('—')
    expect(formatBytes(undefined)).toBe('—')
    expect(formatBytes(-1)).toBe('—')
    expect(formatBytes(500)).toBe('500 B')
    expect(formatBytes(2048)).toBe('2.0 KB')
    expect(formatBytes(500 * 1024)).toBe('500 KB')
    expect(formatBytes(1.5 * 1024 * 1024)).toBe('1.5 MB')
  })
})
