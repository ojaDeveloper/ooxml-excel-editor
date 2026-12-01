import { test, expect } from '@playwright/test'
import ExcelJS from 'exceljs'

for (const [shell, url, handle] of [
  ['Vue 3', '/', '__excelViewer'],
  ['React', '/react.html', '__excelViewerReact'],
  ['Vue 2', 'http://localhost:5302/', '__excelViewerVue2'],
] as const) {
  test(`${shell}: a superseded workbook never replaces the latest request`, async ({ page }, testInfo) => {
    async function fixture(name: string) {
      const workbook = new ExcelJS.Workbook()
      workbook.addWorksheet(name).getCell('A1').value = name
      return Buffer.from(await workbook.xlsx.writeBuffer())
    }
    const oldBytes = await fixture('Old request')
    const newBytes = await fixture('New request')
    let release!: () => void
    const blocked = new Promise<void>(resolve => { release = resolve })
    await page.route('**/audit-slow.xlsx', async route => {
      await blocked
      await route.fulfill({ body: oldBytes })
    })
    await page.route('**/audit-fast.xlsx', route => route.fulfill({ body: newBytes }))

    await page.goto(url)
    await page.locator('input[type=file]').first().setInputFiles({
      name: 'initial.xlsx', mimeType: 'application/octet-stream', buffer: newBytes,
    })
    await page.waitForFunction(h => !!(window as any)[h]?.getWorkbook(), handle)
    const seen = page.waitForRequest('**/audit-slow.xlsx')
    await page.evaluate(h => {
      const w = window as any
      w.auditOldLoad = w[h].load('/audit-slow.xlsx')
    }, handle)
    await seen
    try {
      await page.evaluate(h => (window as any)[h].load('/audit-fast.xlsx'), handle)
      await expect.poll(() => page.evaluate(h => (window as any)[h]?.getWorkbook()?.sheets[0]?.name, handle)).toBe('New request')
    } finally {
      release()
    }
    await page.evaluate(() => (window as any).auditOldLoad)
    await page.screenshot({ path: testInfo.outputPath('current-workbook.png') })
    expect(await page.evaluate(h => (window as any)[h]?.getWorkbook()?.sheets[0]?.name, handle)).toBe('New request')
  })
}
