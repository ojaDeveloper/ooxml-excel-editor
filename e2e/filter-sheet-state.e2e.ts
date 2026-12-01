import { test, expect } from '@playwright/test'
import ExcelJS from 'exceljs'

for (const [shell, url, handle] of [
  ['Vue 3', '/', '__excelViewer'],
  ['React', '/react.html', '__excelViewerReact'],
  ['Vue 2', 'http://localhost:5302/', '__excelViewerVue2'],
] as const) {
  test(`${shell}: an empty filter stays empty and belongs only to its worksheet`, async ({ page }, testInfo) => {
    const workbook = new ExcelJS.Workbook()
    for (const name of ['First', 'Second']) {
      const sheet = workbook.addWorksheet(name)
      sheet.addRows([['Key'], ['One'], ['Two']])
      sheet.autoFilter = 'A1:A3'
    }
    const mimeType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    await page.goto(url)
    await page.locator('input[type=file]').first().setInputFiles({
      name: 'filter-sheets.xlsx', mimeType, buffer: Buffer.from(await workbook.xlsx.writeBuffer()),
    })
    await page.waitForFunction(h => !!(window as any)[h]?.rectOf(0, 0), handle)
    const popup = page.locator('.ooxml-filterpop')
    const open = async () => {
      await page.evaluate(h => (window as any)[h].openFilterConditionDialog(0), handle)
      await popup.getByRole('button', { name: '按内容' }).click()
    }
    const filtered = () => page.evaluate(h => (window as any)[h].hasFilters(), handle)
    const clickSheet = (name: string) =>
      page.locator('.sheet-tabs, .rxl-tabs, .ov-sheet-tabs').getByRole('button', { name, exact: true }).click()

    await open()
    await popup.locator('[data-all]').uncheck()
    await popup.getByRole('button', { name: '确定' }).click()
    await expect.poll(filtered).toBe(true)
    await open()
    await page.screenshot({ path: testInfo.outputPath('empty-filter.png') })
    await expect(popup.locator('[data-v]:checked')).toHaveCount(0)
    await page.keyboard.press('Escape')

    await clickSheet('Second')
    await expect.poll(filtered).toBe(false)
    await clickSheet('First')
    await expect.poll(filtered).toBe(true)
    await open()
    await expect(popup.locator('[data-v]:checked')).toHaveCount(0)
    await popup.getByRole('button', { name: '清除筛选' }).click()
    await expect.poll(filtered).toBe(false)
  })
}
