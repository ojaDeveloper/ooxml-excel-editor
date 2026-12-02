import { expect, test, type Page } from '@playwright/test'
import ExcelJS from 'exceljs'

async function load(page: Page, handle: string, sheetName: string): Promise<void> {
  const workbook = new ExcelJS.Workbook()
  workbook.addWorksheet(sheetName).getCell('A1').value = sheetName
  await page.locator('input[type="file"]').first().setInputFiles({
    name: 'fixture.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: Buffer.from(await workbook.xlsx.writeBuffer() as ArrayBuffer),
  })
  await page.waitForFunction(([key, name]) => (window as any)[key]?.getWorkbook()?.sheets[0]?.name === name, [handle, sheetName])
}

for (const [url, handle] of [
  ['/', '__excelViewer'], ['/react.html', '__excelViewerReact'], ['http://localhost:5302/', '__excelViewerVue2'],
]) {
  test(`${handle}: pending image stays with its original workbook`, async ({ page }, info) => {
    await page.goto(url)
    await load(page, handle, 'Old workbook')
    await page.locator('.edit-toggle').click()
    const start = () => page.evaluate(async key => {
      const scope = window as any
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 20
      canvas.getContext('2d')!.fillRect(0, 0, 20, 20)
      const blob = (await new Promise<Blob | null>(resolve => canvas.toBlob(resolve)))!
      const read = blob.arrayBuffer.bind(blob)
      const gate = new Promise<void>(resolve => { scope.resumeImage = resolve })
      blob.arrayBuffer = async () => { await gate; return read() }
      scope.pendingImage = scope[key].insertImageBlob(blob, 'float', { row: 0, col: 0 })
    }, handle)
    const finish = () => page.evaluate(async key => {
      const scope = window as any
      scope.resumeImage()
      const applied = await scope.pendingImage
      return { applied, images: scope[key].getWorkbook().sheets[0].images.length }
    }, handle)
    await start()
    expect(await finish()).toEqual({ applied: true, images: 1 })
    await start()
    await load(page, handle, 'New workbook')
    const result = await finish()
    await page.screenshot({ path: info.outputPath('after-pending-image.png') })
    expect(result).toEqual({ applied: false, images: 0 })
  })
}
