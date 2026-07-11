import { describe, it, expect } from 'vitest'
import { resolveEditable, isCellLocked, isProtectedReadOnly } from '../permissions'
import { EditController, type EditControllerHost } from '../edit-controller'
import { makeDefaultStyle, cellKey, type CellStyle, type SheetModel, type WorkbookModel } from '../../model/types'

/** 建带样式表的 sheet(protection 逻辑要读 sheet.styles)。 */
function sheetWith(opts: Partial<SheetModel> = {}): SheetModel {
  const unlocked: CellStyle = { ...makeDefaultStyle(), protection: { locked: false } }
  return {
    name: 'S', index: 0, state: 'visible', dimension: { rows: 5, cols: 5 },
    cells: new Map(), styles: [makeDefaultStyle(), unlocked], merges: [], columns: new Map(), rows: new Map(),
    defaultColWidth: 64, defaultRowHeight: 20, freeze: { frozenRows: 0, frozenCols: 0 },
    conditional: [], dataValidations: [], images: [], charts: [], shapes: [], sparklines: [], pivotTables: [],
    showGridLines: true, ...opts,
  } as unknown as SheetModel
}

describe('单元格锁定 + 工作表保护(审阅选项卡)', () => {
  it('isCellLocked:缺省锁定;显式 locked:false 才未锁', () => {
    const s = sheetWith()
    s.cells.set(cellKey(0, 0), { row: 0, col: 0, type: 'empty', raw: null, styleId: 0 } as never) // 默认样式=锁定
    s.cells.set(cellKey(0, 1), { row: 0, col: 1, type: 'empty', raw: null, styleId: 1 } as never) // unlocked 样式
    expect(isCellLocked(s, 0, 0)).toBe(true)
    expect(isCellLocked(s, 0, 1)).toBe(false)
    expect(isCellLocked(s, 3, 3)).toBe(true) // 无格 → 回落 styles[0] 默认锁定
  })

  it('未保护:protection 不影响可编辑;保护后锁定格只读、解锁格仍可编辑', () => {
    const s = sheetWith()
    s.cells.set(cellKey(0, 1), { row: 0, col: 1, type: 'empty', raw: null, styleId: 1 } as never) // 解锁
    const cfg = { editable: true }
    expect(resolveEditable(s, 0, 0, cfg)).toBe(true) // 未保护
    expect(isProtectedReadOnly(s, 0, 0)).toBe(false)
    s.sheetProtection = { protected: true }
    expect(resolveEditable(s, 0, 0, cfg)).toBe(false) // 锁定格 → 只读
    expect(resolveEditable(s, 0, 1, cfg)).toBe(true) // 解锁格 → 仍可编辑
  })

  it('允许编辑区域:保护时区域内的锁定格放行', () => {
    const s = sheetWith({ sheetProtection: { protected: true }, protectedRanges: [{ name: 'r', range: { top: 1, left: 1, bottom: 2, right: 2 } }] })
    const cfg = { editable: true }
    expect(resolveEditable(s, 0, 0, cfg)).toBe(false) // 区域外锁定 → 只读
    expect(resolveEditable(s, 1, 1, cfg)).toBe(true) // 区域内 → 放行
    expect(resolveEditable(s, 2, 2, cfg)).toBe(true) // 区域内右下角
  })
})

// ---- EditController 编辑 API(单次撤销)----
function ec(sheet: SheetModel) {
  const workbook = { sheets: [sheet], activeSheet: 0, themeColors: [], date1904: false } as unknown as WorkbookModel
  const host: EditControllerHost = {
    getSheet: () => sheet, getWorkbook: () => workbook, getDate1904: () => false,
    isEditable: () => true, isEditingEnabled: () => true, getActiveSheetIndex: () => 0,
    isRecalcEnabled: () => false, getEngineFactory: () => null,
    onModelChange: () => {}, rebuildOverlays: () => {}, emit: () => {},
  }
  return { workbook, controller: new EditController(host) }
}

describe('EditController 保护相关(单次撤销)', () => {
  it('setCellsLocked:解锁区域;undo 还原', () => {
    const s = sheetWith()
    const { controller } = ec(s)
    expect(controller.setCellsLocked({ top: 0, left: 0, bottom: 0, right: 0 }, false)).toBe(true)
    expect(isCellLocked(s, 0, 0)).toBe(false)
    controller.undo()
    expect(isCellLocked(s, 0, 0)).toBe(true) // 还原默认锁定
  })

  it('setSheetProtection:设/清 + undo', () => {
    const s = sheetWith()
    const { controller } = ec(s)
    controller.setSheetProtection({ protected: true, password: 'p' })
    expect(s.sheetProtection?.protected).toBe(true)
    controller.undo()
    expect(s.sheetProtection).toBeUndefined() // undo 从"未保护"快照还原,清掉键
    controller.redo()
    expect(s.sheetProtection?.protected).toBe(true)
  })

  it('setWorkbookProtection:设/清 + undo', () => {
    const s = sheetWith()
    const { workbook, controller } = ec(s)
    controller.setWorkbookProtection({ lockStructure: true })
    expect(workbook.protection?.lockStructure).toBe(true)
    controller.undo()
    expect(workbook.protection).toBeUndefined()
  })

  it('setProtectedRanges:替换 + undo', () => {
    const s = sheetWith()
    const { controller } = ec(s)
    controller.setProtectedRanges([{ name: 'a', range: { top: 0, left: 0, bottom: 1, right: 1 } }])
    expect(s.protectedRanges?.length).toBe(1)
    controller.undo()
    expect(s.protectedRanges).toBeUndefined()
  })
})
