import { describe, it, expect } from 'vitest'
import ExcelJS from 'exceljs'
import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate'
import { parseWorkbook } from '../../parser/index'
import { workbookToXlsxBlob } from '../../export/xlsx-writer'
import { injectBackgroundsIntoZip } from '../../export/ws-background'
import { applyCommand } from '../commands'
import type { SheetModel, WorkbookModel } from '../../model/types'

// 1×1 透明 PNG
const PNG_1x1 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='

async function baseBuffer(): Promise<ArrayBuffer> {
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('S')
  for (let i = 1; i <= 6; i++) ws.getCell('A' + i).value = i
  return (await wb.xlsx.writeBuffer()) as ArrayBuffer
}

describe('set-page-config 命令可撤销(1.16.0)', () => {
  it('替换 pageSetup(pageBreaks 未在命令里 → 不动),逆命令还原前态', () => {
    const sheet = { pageSetup: { orientation: 'portrait' }, pageBreaks: { rows: [2], cols: [] } } as unknown as SheetModel
    const { inverse } = applyCommand(sheet, { kind: 'set-page-config', pageSetup: { orientation: 'landscape', scale: 80 } })
    expect(sheet.pageSetup?.orientation).toBe('landscape')
    expect(sheet.pageSetup?.scale).toBe(80)
    expect(sheet.pageBreaks?.rows).toEqual([2]) // 未在命令里 → 保持
    applyCommand(sheet, inverse) // undo
    expect(sheet.pageSetup?.orientation).toBe('portrait')
    expect(sheet.pageSetup?.scale).toBeUndefined()
  })

  it('前态为 undefined 也能还原(prior undefined → undo 回 undefined)', () => {
    const sheet = {} as unknown as SheetModel
    const { inverse } = applyCommand(sheet, { kind: 'set-page-config', pageSetup: { orientation: 'landscape' } })
    expect(sheet.pageSetup?.orientation).toBe('landscape')
    applyCommand(sheet, inverse)
    expect(sheet.pageSetup).toBeUndefined()
  })

  it('分页符替换 + 撤销', () => {
    const sheet = { pageBreaks: { rows: [1], cols: [] } } as unknown as SheetModel
    const { inverse } = applyCommand(sheet, { kind: 'set-page-config', pageBreaks: { rows: [1, 3], cols: [2] } })
    expect(sheet.pageBreaks).toEqual({ rows: [1, 3], cols: [2] })
    applyCommand(sheet, inverse)
    expect(sheet.pageBreaks).toEqual({ rows: [1], cols: [] })
  })
})

describe('背景 / 水印命令可撤销(1.16.0)', () => {
  it('set-page-config background / watermark 替换 + 撤销', () => {
    const sheet = {} as unknown as SheetModel
    const { inverse } = applyCommand(sheet, { kind: 'set-page-config', background: { src: 'x' }, watermark: { text: '机密' } })
    expect(sheet.background?.src).toBe('x')
    expect(sheet.watermark?.text).toBe('机密')
    applyCommand(sheet, inverse) // undo
    expect(sheet.background).toBeUndefined()
    expect(sheet.watermark).toBeUndefined()
  })
})

describe('工作表背景导出回注(1.16.0)', () => {
  it('设背景 → 导出 → zip 含 media + sheet <picture>', async () => {
    const model = await parseWorkbook(await baseBuffer())
    model.sheets[0].background = { src: PNG_1x1, mime: 'image/png' }
    const blob = await workbookToXlsxBlob(model)
    const files = unzipSync(new Uint8Array(await blob.arrayBuffer()))
    expect(Object.keys(files).some((k) => /^xl\/media\/wsbg\d+\.png$/.test(k))).toBe(true)
    expect(strFromU8(files['xl/worksheets/sheet1.xml'])).toContain('<picture r:id=')
  })

  it('sheet 重排(显示顺序 ≠ 文件编号)→ 背景挂到正确的表(按 rels 映射,非 positional)', () => {
    // 构造:显示顺序 sheet0 → rId2 → sheet2.xml;sheet1 → rId1 → sheet1.xml(即反排)
    const src: Record<string, Uint8Array> = {
      '[Content_Types].xml': strToU8('<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"></Types>'),
      'xl/workbook.xml': strToU8('<?xml version="1.0"?><workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Second" sheetId="2" r:id="rId2"/><sheet name="First" sheetId="1" r:id="rId1"/></sheets></workbook>'),
      'xl/_rels/workbook.xml.rels': strToU8('<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/></Relationships>'),
      'xl/worksheets/sheet1.xml': strToU8('<worksheet xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheetData/></worksheet>'),
      'xl/worksheets/sheet2.xml': strToU8('<worksheet xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheetData/></worksheet>'),
    }
    // 只给模型的第 0 个表(显示顺序首个 = "Second" = sheet2.xml)设背景
    const model = { sheets: [{ background: { src: PNG_1x1, mime: 'image/png' } }, {}] } as unknown as WorkbookModel
    const out = unzipSync(injectBackgroundsIntoZip(zipSync(src), model))
    expect(strFromU8(out['xl/worksheets/sheet2.xml'])).toContain('<picture r:id=') // 挂到正确的表
    expect(strFromU8(out['xl/worksheets/sheet1.xml'])).not.toContain('<picture') // 没挂错到 sheet1
  })
})

describe('页面设置导出往返(1.16.0)', () => {
  it('orientation / 纸张 / printArea / printTitleRows 导出后重解析存活', async () => {
    const model = await parseWorkbook(await baseBuffer())
    model.sheets[0].pageSetup = {
      orientation: 'landscape',
      paperFormat: 'a3',
      margins: { top: 20, bottom: 20, left: 15, right: 15, header: 8, footer: 8 },
      printArea: { top: 0, left: 0, bottom: 4, right: 0 },
      printTitleRows: [0, 0],
    }
    const blob = await workbookToXlsxBlob(model)
    const re = await parseWorkbook(await blob.arrayBuffer())
    const ps = re.sheets[0].pageSetup!
    expect(ps.orientation).toBe('landscape')
    expect(ps.paperFormat).toBe('a3')
    expect(ps.printArea).toEqual({ top: 0, left: 0, bottom: 4, right: 0 })
    expect(ps.printTitleRows).toEqual([0, 0])
  })
})
