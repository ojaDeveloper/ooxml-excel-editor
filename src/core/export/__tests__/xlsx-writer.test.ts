import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import ExcelJS from 'exceljs'
import { workbookToXlsxBlob } from '../xlsx-writer'
import { parsePageSetup } from '../../parser/exceljs-adapter'
import { parseWorkbook } from '../../parser/index'
import type { CellStyle, SheetModel, WorkbookModel } from '../../model/types'
import { cellKey } from '../../model/types'
import { findValidationRuleAt, validateCellValue } from '../../edit/data-validation'

function loadSample(): ArrayBuffer {
  const buf = readFileSync(join(__dirname, '..', '..', '..', '..', 'public', 'sample.xlsx'))
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)
}

function style(over: Partial<CellStyle> = {}): CellStyle {
  return {
    font: { name: 'Arial', size: 11, bold: false, italic: false, underline: false, strike: false, color: '#000000' },
    fill: { type: 'none' },
    borders: {},
    hAlign: 'general',
    vAlign: 'bottom',
    wrapText: false,
    shrinkToFit: false,
    textRotation: 0,
    indent: 0,
    numFmt: 'General',
    ...over,
  } as CellStyle
}

function workbook(): WorkbookModel {
  const styles = [style(), style({ font: { name: 'Arial', size: 11, bold: true, italic: false, underline: false, strike: false, color: '#FF0000' } })]
  const cells = new Map([
    [cellKey(0, 0), { row: 0, col: 0, type: 'number', raw: 42, styleId: 1 }],
    [cellKey(0, 1), { row: 0, col: 1, type: 'formula', raw: 84, formula: '=A1*2', styleId: 0 }],
    [cellKey(1, 0), { row: 1, col: 0, type: 'string', raw: 'hi', styleId: 0 }],
  ])
  const sheet = {
    name: 'S1',
    index: 0,
    state: 'visible',
    cells,
    styles,
    merges: [{ top: 2, left: 0, bottom: 2, right: 1 }],
    columns: new Map([[0, { width: 69, hidden: false }]]),
    rows: new Map([[0, { height: 30, hidden: false }]]),
    images: [],
    freeze: { frozenRows: 1, frozenCols: 1 },
    dimension: { rows: 3, cols: 2 },
  } as unknown as SheetModel
  return { sheets: [sheet], activeSheet: 0, themeColors: [], date1904: false } as unknown as WorkbookModel
}

describe('xlsx-writer 往返(从模型重建 → 重解析,值/样式/合并/几何存活)', () => {
  it('解析样例→写→重解析:值 + 加粗 + 公式 + 合并 + 列宽 + 冻结', async () => {
    const blob = await workbookToXlsxBlob(workbook())
    const buf = await blob.arrayBuffer()
    const wb2 = new ExcelJS.Workbook()
    await wb2.xlsx.load(buf)
    const ws = wb2.getWorksheet('S1')!

    expect(ws.getCell(1, 1).value).toBe(42) // 数值存活
    expect(ws.getCell(1, 1).font?.bold).toBe(true) // 加粗存活
    expect(ws.getCell(2, 1).value).toBe('hi') // 字符串存活
    const f = ws.getCell(1, 2).value as { formula: string; result: number }
    expect(f.formula).toBe('A1*2') // 公式文本(去 = )
    expect(f.result).toBe(84) // 缓存结果
    expect(ws.model.merges).toContain('A3:B3') // 合并存活
    expect(ws.getColumn(1).width).toBeGreaterThan(8) // 列宽(px→字符)合理
    expect(ws.views?.[0]?.state).toBe('frozen') // 冻结存活
  })

  it('数据有效性往返:list + whole 规则导出后重解析存活(数据选项卡 authoring)', async () => {
    const wb = workbook()
    wb.sheets[0].dataValidationRules = [
      { range: { top: 0, left: 0, bottom: 4, right: 0 }, type: 'list', formulae: [], options: ['苹果', '香蕉', '橙子'], allowBlank: true },
      { range: { top: 0, left: 1, bottom: 4, right: 1 }, type: 'whole', operator: 'between', formulae: [1, 100], allowBlank: false, showErrorMessage: true, error: '请输入 1-100', errorStyle: 'stop' },
    ]
    const buf = await (await workbookToXlsxBlob(wb)).arrayBuffer()
    const wb2 = new ExcelJS.Workbook()
    await wb2.xlsx.load(buf)
    const dv: any = (wb2.getWorksheet('S1') as any).dataValidations?.model ?? {}
    const entries = Object.entries(dv)
    const list = entries.find(([, v]) => (v as any).type === 'list')
    const whole = entries.find(([, v]) => (v as any).type === 'whole')
    expect(list, 'list 规则往返').toBeTruthy()
    expect((list![1] as any).formulae[0]).toContain('苹果')
    expect(whole, 'whole 规则往返').toBeTruthy()
    expect((whole![1] as any).operator).toBe('between')
    expect((whole![1] as any).formulae.map(String)).toEqual(['1', '100']) // ExcelJS 重解析回 number,归一化比对
  })

  it('页面选项卡往返:方向 + 打印网格线/行号列标(printOptions)导出后重解析存活(批 B)', async () => {
    const wb = workbook()
    wb.sheets[0].pageSetup = { orientation: 'landscape', printGridLines: true, printHeadings: true }
    const buf = await (await workbookToXlsxBlob(wb)).arrayBuffer()
    const wb2 = new ExcelJS.Workbook()
    await wb2.xlsx.load(buf)
    const ws = wb2.getWorksheet('S1')!
    const ps = parsePageSetup(ws)
    expect(ps?.orientation).toBe('landscape')
    expect(ps?.printGridLines, '打印网格线往返').toBe(true)
    expect(ps?.printHeadings, '打印行号列标往返').toBe(true)
  })

  it('审阅往返:单元格锁定 + 工作表保护导出后重解析存活', async () => {
    const wb = workbook()
    // A1 解锁(styleId 指向新解锁样式);工作表保护开启
    wb.sheets[0].styles.push(style({ protection: { locked: false } }))
    const unlockedId = wb.sheets[0].styles.length - 1
    wb.sheets[0].cells.set(cellKey(0, 0), { row: 0, col: 0, type: 'number', raw: 42, styleId: unlockedId } as never)
    wb.sheets[0].sheetProtection = { protected: true, allow: { selectLockedCells: true, sort: true } }
    const buf = await (await workbookToXlsxBlob(wb)).arrayBuffer()
    const re = await parseWorkbook(buf)
    const s = re.sheets[0]
    // 工作表保护往返
    expect(s.sheetProtection?.protected, '工作表保护往返').toBe(true)
    // 单元格解锁往返(A1 未锁,其它默认锁定)
    const a1 = s.cells.get(cellKey(0, 0))!
    expect(s.styles[a1.styleId].protection?.locked, 'A1 解锁往返').toBe(false)
    const b1 = s.cells.get(cellKey(0, 1))
    // B1 用默认锁定样式(无 protection 字段 = 锁定)
    expect(b1 ? s.styles[b1.styleId].protection?.locked !== false : true).toBe(true)
  })

  it('审阅往返:工作簿保护(lockStructure)zip 回注进 workbook.xml', async () => {
    const { unzipSync, strFromU8 } = await import('fflate')
    const wb = workbook()
    wb.protection = { lockStructure: true }
    const bytes = new Uint8Array(await (await workbookToXlsxBlob(wb)).arrayBuffer())
    const files = unzipSync(bytes)
    const xml = strFromU8(files['xl/workbook.xml'])
    expect(xml).toContain('<workbookProtection')
    expect(xml).toContain('lockStructure="1"')
  })

  it('富文本往返:每段字体(颜色/粗体)不丢', async () => {
    const wb = workbook()
    wb.sheets[0].cells.set(cellKey(1, 1), {
      row: 1, col: 1, type: 'richtext', raw: 'AB',
      rich: [
        { text: 'A', font: { color: '#FF0000', bold: true } },
        { text: 'B', font: { color: '#0000FF' } },
      ],
      styleId: 0,
    } as never)
    const buf = await (await workbookToXlsxBlob(wb)).arrayBuffer()
    const re = await parseWorkbook(buf)
    const cell = re.sheets[0].cells.get(cellKey(1, 1))!
    expect(cell.type).toBe('richtext')
    expect(cell.rich?.length).toBe(2)
    expect(String(cell.rich?.[0].font?.color).toUpperCase()).toBe('#FF0000') // 红(以前导出丢)
    expect(cell.rich?.[0].font?.bold).toBe(true)
    expect(String(cell.rich?.[1].font?.color).toUpperCase()).toBe('#0000FF') // 蓝
  })

  it('双下划线往返:underlineStyle=double 导出为 "double",重解析仍是 double', async () => {
    const wb = workbook()
    wb.sheets[0].styles.push(style({ font: { name: 'Arial', size: 11, bold: false, italic: false, underline: true, underlineStyle: 'double', strike: false, color: '#000000' } }))
    const dblId = wb.sheets[0].styles.length - 1
    wb.sheets[0].cells.set(cellKey(1, 1), { row: 1, col: 1, type: 'string', raw: 'U', styleId: dblId } as never)
    const buf = await (await workbookToXlsxBlob(wb)).arrayBuffer()
    // ExcelJS 直读:underline 写成字符串 'double'
    const wb2 = new ExcelJS.Workbook()
    await wb2.xlsx.load(buf)
    expect(wb2.getWorksheet('S1')!.getCell(2, 2).font?.underline).toBe('double')
    // 我们的解析器往返:underline=true + underlineStyle='double'
    const re = await parseWorkbook(buf)
    const cell = re.sheets[0].cells.get(cellKey(1, 1))!
    const f = re.sheets[0].styles[cell.styleId!].font
    expect(f.underline).toBe(true)
    expect(f.underlineStyle).toBe('double')
  })

  it('编辑一格再导出:新值进入 xlsx', async () => {
    const wb = workbook()
    wb.sheets[0].cells.set(cellKey(1, 0), { row: 1, col: 0, type: 'string', raw: 'EDITED', styleId: 0 } as never)
    const wb2 = new ExcelJS.Workbook()
    await wb2.xlsx.load(await (await workbookToXlsxBlob(wb)).arrayBuffer())
    expect(wb2.getWorksheet('S1')!.getCell(2, 1).value).toBe('EDITED')
  })

  it('图片导出:twoCell 锚出 br(随格缩放),oneCell 锚出 ext(F2)', async () => {
    const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
    const wb = workbook()
    const s = wb.sheets[0] as any
    s.defaultColWidth = 64
    s.defaultRowHeight = 20
    s.images = [
      { src: PNG, from: { col: 1, colOffEmu: 0, row: 1, rowOffEmu: 0 }, to: { col: 3, colOffEmu: 0, row: 2, rowOffEmu: 0 } }, // twoCell
      { src: PNG, from: { col: 0, colOffEmu: 95250, row: 0, rowOffEmu: 0 }, extWidthEmu: 952500, extHeightEmu: 952500 }, // oneCell + 偏移
    ]
    const wb2 = new ExcelJS.Workbook()
    await wb2.xlsx.load(await (await workbookToXlsxBlob(wb)).arrayBuffer())
    const imgs = wb2.getWorksheet('S1')!.getImages()
    expect(imgs).toHaveLength(2)
    const twoCell = imgs.find((i) => i.range.br)!
    const oneCell = imgs.find((i) => !i.range.br)!
    expect(twoCell.range.br!.nativeCol).toBe(3) // br 到第 4 列
    expect(oneCell.range.tl.nativeColOff).toBeGreaterThan(0) // 子格 EMU 偏移保真(非 0)
  })
})

describe('xlsx-writer overlay 高保真(重载原件叠加;F3)', () => {
  it.each(['rebuild', 'overlay'] as const)('keeps validation priority at each cell after %s round trip', async fidelity => {
    const original = new ExcelJS.Workbook()
    original.addWorksheet('Rules').getCell('A1').value = 3
    const sourceBuffer = await original.xlsx.writeBuffer()
    const model = await parseWorkbook(sourceBuffer)
    model.sheets[0].dataValidationRules = [
      { range: { top: 1, left: 1, bottom: 3, right: 1 }, type: 'whole', operator: 'between', formulae: [1, 10], allowBlank: false },
      { range: { top: 0, left: 0, bottom: 1048575, right: 2 }, type: 'list', formulae: ['"Opt"'], allowBlank: false },
    ]
    const file = await workbookToXlsxBlob(model, { fidelity, sourceBuffer })
    const reopened = await parseWorkbook(await file.arrayBuffer())
    const sheet = reopened.sheets[0]
    expect(findValidationRuleAt(sheet, 1, 1)?.type).toBe('whole')
    expect(validateCellValue(findValidationRuleAt(sheet, 2, 1)!, 4)).toBe(null)
    expect(findValidationRuleAt(sheet, 0, 1)?.type).toBe('list')
    expect(findValidationRuleAt(sheet, 2, 0)?.type).toBe('list')
    expect(findValidationRuleAt(sheet, 2, 2)?.type).toBe('list')
    expect(findValidationRuleAt(sheet, 1048575, 1)?.type).toBe('list')
    expect(sheet.dataValidationRules).toHaveLength(5)
  })

  it('rejects an export that would silently rebase an overlapping relative rule', async () => {
    const model = workbook()
    model.sheets[0].dataValidationRules = [
      { range: { top: 0, left: 0, bottom: 0, right: 0 }, type: 'list', formulae: ['"Allow"'], allowBlank: true },
      { range: { top: 0, left: 0, bottom: 2, right: 0 }, type: 'custom', formulae: ['B1>0'], allowBlank: false },
    ]
    await expect(workbookToXlsxBlob(model)).rejects.toThrow('A1:A3')
  })

  it('keeps data with its worksheet name when sheets are reordered or removed', async () => {
    const original = new ExcelJS.Workbook()
    for (const [name, value] of [['North', 'north'], ['Archived', 'excluded'], ['South', 'south']]) {
      original.addWorksheet(name).getCell('A1').value = value
    }
    const sourceBuffer = await original.xlsx.writeBuffer()
    const model = await parseWorkbook(sourceBuffer)
    model.sheets = [model.sheets[2], model.sheets[0]]
    const reopened = new ExcelJS.Workbook()
    await reopened.xlsx.load(await (await workbookToXlsxBlob(model, { fidelity: 'overlay', sourceBuffer })).arrayBuffer())
    expect(reopened.worksheets.map(ws => [ws.name, ws.getCell('A1').value])).toEqual([
      ['South', 'south'], ['North', 'north'],
    ])
    expect(reopened.getWorksheet('Archived')).toBeUndefined()
  })

  it('round-trips removed notes and rules, unhidden dimensions and the modeled filter', async () => {
    const source = new ExcelJS.Workbook()
    const ws = source.addWorksheet('Data')
    ws.getCell('A1').value = 'Header'
    ws.getCell('A1').note = 'Keep this'
    ws.getCell('A2').value = 'Edited row'
    ws.getCell('A2').note = 'Remove this'
    ws.getCell('A3').note = 'Remove this blank cell'
    ws.getRow(2).hidden = true
    ws.getColumn(1).hidden = true
    ws.autoFilter = 'A1:A3'
    ws.getCell('A1').dataValidation = { type: 'list', formulae: ['"One,Two"'] }
    ws.getCell('A2').dataValidation = { type: 'whole', operator: 'between', formulae: [1, 10] }
    const sourceBuffer = await source.xlsx.writeBuffer()
    const model = await parseWorkbook(sourceBuffer)
    const sheet = model.sheets[0]
    sheet.cells.get(cellKey(1, 0))!.comment = undefined
    sheet.cells.delete(cellKey(2, 0))
    sheet.rows.get(1)!.hidden = false
    sheet.columns.get(0)!.hidden = false
    sheet.dataValidationRules = sheet.dataValidationRules!.filter(rule => rule.type === 'list')
    sheet.autoFilterRange = { top: 0, left: 0, bottom: 1, right: 0 }

    for (const fidelity of ['overlay', 'rebuild'] as const) {
      const output = await workbookToXlsxBlob(model, { fidelity, sourceBuffer })
      const reopened = (await parseWorkbook(await output.arrayBuffer())).sheets[0]
      expect(reopened.cells.get(cellKey(0, 0))?.comment, fidelity).toBe('Keep this')
      expect(reopened.cells.get(cellKey(1, 0))?.comment, fidelity).toBeUndefined()
      expect(reopened.cells.get(cellKey(2, 0))?.comment, fidelity).toBeUndefined()
      expect(reopened.rows.get(1)?.hidden, fidelity).not.toBe(true)
      expect(reopened.columns.get(0)?.hidden, fidelity).not.toBe(true)
      expect(reopened.dataValidationRules?.map(rule => rule.type), fidelity).toEqual(['list'])
      expect(reopened.autoFilterRange, fidelity).toEqual(sheet.autoFilterRange)
    }

    sheet.dataValidationRules = undefined
    sheet.autoFilterRange = undefined
    const cleared = await workbookToXlsxBlob(model, { fidelity: 'overlay', sourceBuffer })
    const reopened = (await parseWorkbook(await cleared.arrayBuffer())).sheets[0]
    expect(reopened.dataValidationRules ?? []).toHaveLength(0)
    expect(reopened.autoFilterRange).toBeUndefined()
  })

  it('overlay 与 rebuild 都保留原件条件格式(1.9.0 起 rebuild 也按模型回写);两者都反映编辑值', async () => {
    const src = loadSample()
    const model = await parseWorkbook(src) // 样例首表有 2 条条件格式
    model.sheets[0].cells.set(cellKey(2, 1), { row: 2, col: 1, type: 'number', raw: 88888, styleId: 0 } as never)

    // overlay:CF 保留 + 编辑值生效
    const ov = new ExcelJS.Workbook()
    await ov.xlsx.load(await (await workbookToXlsxBlob(model, { fidelity: 'overlay', sourceBuffer: src })).arrayBuffer())
    const ovCF = (ov.worksheets[0] as unknown as { conditionalFormattings?: unknown[] }).conditionalFormattings ?? []
    expect(ovCF.length).toBeGreaterThan(0) // 条件格式存活
    expect(ov.worksheets[0].getCell(3, 2).value).toBe(88888) // 编辑值叠加生效

    // rebuild:1.9.0 起也回写条件格式(parsed 规则用 raw 原样写),编辑值仍在
    const rb = new ExcelJS.Workbook()
    await rb.xlsx.load(await (await workbookToXlsxBlob(model, {})).arrayBuffer())
    const rbCF = (rb.worksheets[0] as unknown as { conditionalFormattings?: unknown[] }).conditionalFormattings ?? []
    expect(rbCF.length).toBeGreaterThan(0) // rebuild 不再丢条件格式
    expect(rb.worksheets[0].getCell(3, 2).value).toBe(88888)
  })

  it('overlay 缺 sourceBuffer → 回退 rebuild(不报错)', async () => {
    const model = await parseWorkbook(loadSample())
    const blob = await workbookToXlsxBlob(model, { fidelity: 'overlay' }) // 无 sourceBuffer
    expect(blob.size).toBeGreaterThan(1000)
  })
})
