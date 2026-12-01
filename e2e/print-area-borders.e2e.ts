import ExcelJS from 'exceljs'
import { expect, test } from '@playwright/test'

async function makeFixture() {
  const workbook = new ExcelJS.Workbook()
  const sheet = workbook.addWorksheet('Borders', {
    views: [{ showGridLines: false }],
    pageSetup: { printArea: 'B2:G14', showGridLines: false },
  })
  const edge = { style: 'thin', color: { argb: 'FFC31329' } } as const
  for (let row = 2; row <= 14; row++) {
    for (let col = 2; col <= 7; col++) {
      sheet.getCell(row, col).border = { top: edge, left: edge, right: edge, bottom: edge }
    }
  }
  sheet.getCell('J17').value = 'Outside print area'
  return Buffer.from(await workbook.xlsx.writeBuffer())
}

function redEdges(element: HTMLCanvasElement | HTMLImageElement) {
  const canvas = element instanceof HTMLCanvasElement ? element : document.createElement('canvas')
  if (element instanceof HTMLImageElement) {
    canvas.width = element.naturalWidth
    canvas.height = element.naturalHeight
    canvas.getContext('2d')!.drawImage(element, 0, 0)
  }
  const { width: w, height: h } = canvas
  const pixels = canvas.getContext('2d')!.getImageData(0, 0, w, h).data
  const red = (x: number, y: number) => {
    const i = (y * w + x) * 4
    return pixels[i] - pixels[i + 1] > 65 && pixels[i + 1] < 165 && pixels[i + 3] > 200
  }
  // Look for a continuous line, not an isolated pixel from an intersecting border.
  const hasLine = (start: number, span: number, pixel: (axis: number, along: number) => boolean) => {
    for (let axis = start; axis < start + 4; axis++) {
      let hits = 0
      for (let along = 0; along < span; along++) if (pixel(axis, along)) hits++
      if (hits > span * 0.8) return true
    }
    return false
  }
  return {
    top: hasLine(0, w, (y, x) => red(x, y)),
    left: hasLine(0, h, red),
    right: hasLine(w - 4, h, red),
    bottom: hasLine(h - 4, w, (y, x) => red(x, y)),
  }
}

test('print preview and Chromium PDF retain the full print-area border', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1600, height: 900 })
  await page.goto('/')
  await page.locator('input[type=file]').first().setInputFiles({
    name: 'print-area-borders.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: await makeFixture(),
  })
  const printArea = () => page.evaluate(() => (window as any).__excelViewer?.getWorkbook()?.sheets[0]?.pageSetup?.printArea)
  await expect.poll(printArea).toEqual({ top: 1, left: 1, bottom: 13, right: 6 })
  await page.getByRole('checkbox', { name: 'Ribbon' }).check()
  await page.locator('.ribbon-tabs').getByRole('tab', { name: '页面' }).click()
  await page.locator('.ribbon-panel').getByRole('button', { name: '打印预览' }).click()
  const preview = page.locator('.ooxml-print-preview')
  const canvas = preview.locator('.ooxml-print-preview-stage canvas')
  await expect(canvas).toBeVisible()
  const allEdges = { top: true, left: true, right: true, bottom: true }
  expect(await canvas.evaluate(redEdges)).toEqual(allEdges)

  const popup = page.waitForEvent('popup')
  await preview.locator('[data-print]').click()
  const printed = await popup
  const image = printed.locator('.page img')
  await expect(image).toHaveCount(1)
  await image.evaluate(img => (img as HTMLImageElement).decode())
  expect(await image.evaluate(redEdges)).toEqual(allEdges)
  const pdf = await printed.pdf({ path: testInfo.outputPath('print-area-borders.pdf'), preferCSSPageSize: true })
  expect(pdf.subarray(0, 5).toString()).toBe('%PDF-')
})
