import { expect, test } from '@playwright/test'
import ExcelJS from 'exceljs'

for (const [url, handle] of [
  ['/', '__excelViewer'], ['/react.html', '__excelViewerReact'], ['http://localhost:5302/', '__excelViewerVue2'],
]) {
  test(`${handle}: row edits and undo preserve manual visibility, not temporary filters`, async ({ page }, info) => {
    const book = new ExcelJS.Workbook()
    const sheet = book.addWorksheet('Filter data')
    sheet.addRows([['Key'], ['keep'], ['drop'], ['keep'], ['drop']])
    sheet.getRow(4).hidden = true
    sheet.autoFilter = 'A1:A5'
    await page.goto(url)
    await page.locator('input[type="file"]').first().setInputFiles({
      name: 'filter.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: Buffer.from(await book.xlsx.writeBuffer() as ArrayBuffer),
    })
    await page.waitForFunction(key => (window as any)[key]?.getWorkbook()?.sheets[0]?.name === 'Filter data', handle)
    await page.locator('.edit-toggle').click()
    const invoke = (name: string, ...args: unknown[]) => page.evaluate(
      ([key, method, data]) => (window as any)[key][method](...data), [handle, name, args] as const,
    )
    const hidden = () => page.evaluate(key => {
      const rows: Map<number, { hidden: boolean }> = (window as any)[key].getWorkbook().sheets[0].rows
      return [...rows].filter(([, row]) => row.hidden).map(([i]) => i + 1).sort((a, b) => a - b)
    }, handle)
    const filter = () => invoke('applyFilterCondition', 0, { type: 'text', op: 'eq', s: 'keep' })
    expect(await filter()).toBe(true)
    expect(await hidden()).toEqual([3, 4, 5])
    expect(await invoke('deleteRows', 2, 1)).toBe(true)
    await invoke('clearAllFilters')
    await page.screenshot({ path: info.outputPath('after-delete-and-clear.png') })
    expect(await hidden()).toEqual([3])
    const bytes = await page.evaluate(async key => {
      const file = await (window as any)[key].exportXlsx()
      return Array.from(new Uint8Array(await file.arrayBuffer()))
    }, handle)
    const reopened = new ExcelJS.Workbook()
    await reopened.xlsx.load(Buffer.from(bytes))
    expect([1, 2, 3, 4].filter(row => reopened.worksheets[0].getRow(row).hidden)).toEqual([3])
    await invoke('undo')
    expect(await hidden()).toEqual([4])
    expect(await filter()).toBe(true)
    expect(await invoke('insertRows', 2, 1)).toBe(true)
    expect(await hidden()).toEqual([5])
    await invoke('undo')
    expect(await hidden()).toEqual([4])
    expect(await invoke('hasFilters')).toBe(false)
  })
}
