import { expect, it } from 'vitest'
import ExcelJS from 'exceljs'
import { workbookToXlsxBlob } from '../xlsx-writer'
import { parseWorkbook } from '../../parser/index'

it('removes explicitly cleared page area, freeze panes and floating images from overlay output', async () => {
  const original = new ExcelJS.Workbook()
  const sheet = original.addWorksheet('Layout')
  sheet.getCell('A1').value = 'data'
  sheet.pageSetup.printArea = 'A1:B2'
  sheet.views = [{ state: 'frozen', xSplit: 1, ySplit: 1 }]
  const base64 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
  sheet.addImage(original.addImage({ base64, extension: 'png' }), 'C1:D2')
  const sourceBuffer = await original.xlsx.writeBuffer()
  const model = await parseWorkbook(sourceBuffer)
  const write = async () => {
    const output = new ExcelJS.Workbook()
    await output.xlsx.load(await (await workbookToXlsxBlob(model, { fidelity: 'overlay', sourceBuffer })).arrayBuffer())
    return output.worksheets[0]
  }
  const unedited = await write()
  expect(unedited.getImages()).toHaveLength(1)
  expect(unedited.pageSetup.printArea).toBe('A1:B2')
  expect(unedited.views.some(view => view.state === 'frozen')).toBe(true)
  const edited = model.sheets[0]
  edited.images = []
  edited.pageSetup!.printArea = undefined
  edited.freeze = { frozenRows: 0, frozenCols: 0 }
  const output = await write()
  expect(output.pageSetup.printArea).toBeUndefined()
  expect(output.views.some(view => view.state === 'frozen')).toBe(false)
  expect(output.getImages()).toHaveLength(0)
})
