import { expect, test, type Page } from '@playwright/test'
import ExcelJS from 'exceljs'

test.use({ permissions: ['clipboard-read', 'clipboard-write'] })

async function loadFixture(page: Page, handle: string) {
  const book = new ExcelJS.Workbook()
  const data = book.addWorksheet('Data')
  data.getCell('A1').value = 2
  data.getCell('B1').value = { formula: 'A1*2', result: 4 }
  data.getCell('C1').value = { formula: 'B1+1', result: 5 }
  data.getCell('D1').value = 6
  data.getCell('D1').font = { bold: true }
  data.getCell('E1').value = { formula: '100+1', result: 999 }
  book.addWorksheet('Summary').getCell('A1').value = { formula: 'Data!C1+1', result: 6 }
  await page.locator('input[type=file]').first().setInputFiles({
    name: 'paste-recalc.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: Buffer.from(await book.xlsx.writeBuffer() as ArrayBuffer),
  })
  await page.waitForFunction(key => (window as any)[key]?.getWorkbook()?.sheets[0]?.name === 'Data', handle)
  await page.locator('.edit-toggle').click()
  await page.waitForFunction(key => (window as any)[key]?.isRecalcReady(), handle)
}

for (const [label, url, handle] of [
  ['Vue 3', '/', '__excelViewer'],
  ['React', '/react.html', '__excelViewerReact'],
  ['Vue 2', 'http://localhost:5302/', '__excelViewerVue2'],
]) {
  for (const kind of ['styled HTML', 'internal clipboard'] as const) {
    for (const mode of ['auto', 'manual'] as const) {
      test(`${label}: ${kind} in ${mode} calculation mode`, async ({ page }, info) => {
        await page.goto(url)
        await loadFixture(page, handle)
        const call = (method: string, ...args: unknown[]) => page.evaluate(
          ([key, name, values]) => (window as any)[key][name](...values), [handle, method, args] as const,
        )
        const values = () => page.evaluate(key => {
          const [data, summary] = (window as any)[key].getWorkbook().sheets
          return {
            input: data.cells.get('0:0').raw,
            direct: data.cells.get('0:1').raw,
            transitive: data.cells.get('0:2').raw,
            unrelated: data.cells.get('0:4').raw,
            crossSheet: summary.cells.get('0:0').raw,
            bold: data.styles[data.cells.get('0:0').styleId].font.bold,
          }
        }, handle)
        const area = page.locator('.render-area, .rxl-render-area, .ov-render-area').first()
        const clickCell = async (col: number) => {
          const rect = await call('rectOf', 0, col)
          const box = (await area.boundingBox())!
          await page.mouse.click(box.x + rect.x + rect.w / 2, box.y + rect.y + rect.h / 2)
        }

        if (mode === 'manual') {
          await page.getByRole('tab', { name: '公式', exact: true }).click()
          await page.getByRole('button', { name: /计算选项/ }).click()
          await page.getByRole('button', { name: /^手动/ }).click()
        }
        const original = { input: 2, direct: 4, transitive: 5, unrelated: 999, crossSheet: 6, bold: false }
        expect(await values()).toEqual(original)
        if (kind === 'styled HTML') {
          await page.evaluate(() => navigator.clipboard.write([new ClipboardItem({
            'text/html': new Blob(['<table><tr><td style="font-weight: bold">6</td></tr></table>'], { type: 'text/html' }),
          })]))
        } else {
          await page.evaluate(() => navigator.clipboard.writeText('paste-recalc test'))
          await clickCell(3)
          await page.keyboard.press('Control+C')
          await expect.poll(() => page.evaluate(async () => {
            for (const item of await navigator.clipboard.read()) {
              if (item.types.includes('text/html') && (await (await item.getType('text/html')).text()).includes('data-ooxml-clip')) return true
            }
            return false
          })).toBe(true)
        }
        await clickCell(0)
        await page.keyboard.press('Control+V')
        await expect.poll(async () => (await values()).input).toBe(6)
        const updated = { input: 6, direct: 12, transitive: 13, unrelated: 999, crossSheet: 14, bold: true }
        if (mode === 'auto') {
          if (label === 'Vue 3') await page.screenshot({ path: info.outputPath('after-paste.png') })
          expect(await values()).toEqual(updated)
          await call('undo')
          expect(await values()).toEqual(original)
          await call('redo')
          expect(await values()).toEqual(updated)
        } else {
          await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
          expect(await values()).toEqual({ ...original, input: 6, bold: true })
          await page.waitForFunction(key => (window as any)[key].isRecalcReady(), handle)
          await page.getByRole('button', { name: /重算工作簿/ }).click()
          expect(await values()).toEqual({ ...updated, unrelated: 101 })
        }
      })
    }
  }
}
