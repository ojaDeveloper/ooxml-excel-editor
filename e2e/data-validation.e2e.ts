import { test, expect, type Page } from '@playwright/test'
import ExcelJS from 'exceljs'
import { writeFileSync, rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const __dirname = dirname(fileURLToPath(import.meta.url))
const FIXTURE = join(__dirname, '..', 'public', '_dv.xlsx')

test.beforeAll(async () => {
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('S')
  ws.getCell('A1').value = '产品'
  ws.getCell('C6').value = '苹果'
  ;(ws as any).dataValidations.add('C6:C1048576', { type: 'list', allowBlank: true, formulae: ['"苹果,香蕉,橙子"'] })
  // E2:整数 1-100 校验(stop)→ 编辑拦截非法输入
  ws.getCell('E6').value = 50
  ws.getCell('E6').dataValidation = {
    type: 'whole', operator: 'between', allowBlank: true, formulae: [1, 100],
    showErrorMessage: true, errorStyle: 'stop', errorTitle: '越界', error: '请输入 1 到 100 的整数',
  }
  const buf = await wb.xlsx.writeBuffer()
  writeFileSync(FIXTURE, Buffer.from(buf as ArrayBuffer))
})
test.afterAll(() => { try { rmSync(FIXTURE) } catch { /* ignore */ } })

const call = (page: Page, handle: string, fn: string, ...args: unknown[]) =>
  page.evaluate(([h, f, a]) => (window as any)[h][f as string](...(a as unknown[])), [handle, fn, args] as const)

function run(label: string, url: string, canvasSel: string, renderAreaSel: string, handle: string) {
  test(`${label}: 数据验证下拉箭头 → 弹选项菜单 → 点选填值(undo 可回退)`, async ({ page }) => {
    await page.goto(url)
    // 经 demo 文件选择器加载(让 demo 的 src=本文件,避免 :src prop 把示例重载回来覆盖)
    await page.locator('input[type="file"]').first().setInputFiles(FIXTURE)
    await expect(page.locator(canvasSel)).toBeVisible({ timeout: 20_000 })
    await page.waitForFunction((h) => { const v = (window as any)[h]; const s = v?.getWorkbook()?.sheets?.[v.getActiveSheet()]; return !!s?.dataValidationLists?.length }, handle, { timeout: 20_000 })
    const ranges = await page.evaluate(h => (window as any)[h].getWorkbook().sheets[0].dataValidations, handle)
    expect(ranges).toEqual([{ top: 5, left: 2, bottom: 1_048_575, right: 2 }])
    await page.locator('.edit-toggle').click() // 进编辑模式(Vue=button / React=label+checkbox 都带 .edit-toggle)

    // 选中 C6(行5列2)→ 下拉箭头画在该格右上
    await call(page, handle, 'setSelection', { top: 5, left: 2, bottom: 5, right: 2 })
    const box = (await page.locator(renderAreaSel).boundingBox())!
    const rect = (await call(page, handle, 'rectOf', 5, 2)) as { x: number; y: number; w: number; h: number }
    // 点格内右侧、垂直居中的下拉按钮(filterButtonBox 把按钮放右侧居中)
    await page.mouse.click(box.x + rect.x + rect.w - 8, box.y + rect.y + rect.h / 2)

    const menu = page.locator('.ooxml-context-menu')
    await expect(menu).toBeVisible()
    await expect(menu).toContainText('香蕉')
    await menu.getByText('香蕉').click()
    expect(await call(page, handle, 'getCellValue', 5, 2)).toBe('香蕉') // 点选填进去了
    await call(page, handle, 'undo')
    expect(await call(page, handle, 'getCellValue', 5, 2)).toBe('苹果') // 可撤销
  })

  test(`${label}: 整数校验拦截非法输入(stop)→ 弹出错提示、值不变;改合法值后写入`, async ({ page }, testInfo) => {
    await page.goto(url)
    await page.locator('input[type="file"]').first().setInputFiles(FIXTURE)
    await expect(page.locator(canvasSel)).toBeVisible({ timeout: 20_000 })
    await page.waitForFunction((h) => { const v = (window as any)[h]; const s = v?.getWorkbook()?.sheets?.[v.getActiveSheet()]; return !!s?.dataValidationRules?.length }, handle, { timeout: 20_000 })
    await page.locator('.edit-toggle').click()

    // E6(行5列4)= 整数 1-100 校验,初值 50。双击进编辑 → 输入 999(越界)
    await call(page, handle, 'setSelection', { top: 5, left: 4, bottom: 5, right: 4 })
    const box = (await page.locator(renderAreaSel).boundingBox())!
    const rect = (await call(page, handle, 'rectOf', 5, 4)) as { x: number; y: number; w: number; h: number }
    await page.mouse.dblclick(box.x + rect.x + rect.w / 2, box.y + rect.y + rect.h / 2)
    const editor = page.locator('textarea.ooxml-cell-editor')
    await expect(editor).toBeVisible()
    await editor.fill('999')
    await editor.press('Enter')

    // 弹出错模态,值仍为 50(未写入)
    const mask = page.locator('.ooxml-validation-mask')
    await expect(mask).toBeVisible()
    await page.screenshot({ path: testInfo.outputPath('validation-dialog.png') })
    await expect(mask).toContainText('请输入 1 到 100 的整数')
    expect(await call(page, handle, 'getCellValue', 5, 4)).toBe(50)
    const dialog = mask.getByRole('alertdialog', { name: '越界' })
    const confirm = dialog.getByRole('button', { name: '知道了' })
    await expect(confirm).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(confirm).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await expect(editor).toBeFocused()

    // 改成合法值 80 → 提交成功写入
    await editor.fill('80')
    await editor.press('Enter')
    await expect(editor).toBeHidden()
    expect(await call(page, handle, 'getCellValue', 5, 4)).toBe(80)
    const grid = page.getByRole('grid', { name: 'S' })
    await expect(grid).toBeFocused()
    await page.keyboard.press('ArrowUp')
    const active = grid.getByRole('gridcell')
    await expect(active).toHaveAttribute('aria-colindex', '5')
    await expect(grid).toHaveAttribute('aria-activedescendant', (await active.getAttribute('id'))!)
  })

  test(`${label}: invalid clipboard batch does not change any destination cell`, async ({ page }, testInfo) => {
    await page.goto(url)
    await page.locator('input[type="file"]').first().setInputFiles(FIXTURE)
    await expect(page.locator(canvasSel)).toBeVisible()
    await page.waitForFunction(h => !!(window as any)[h]?.getWorkbook()?.sheets[0]?.dataValidationRules?.length, handle)
    await page.locator('.edit-toggle').click()
    await call(page, handle, 'setSelection', { top: 5, left: 3, bottom: 5, right: 3 })

    const paste = (number: number, html: boolean) => page.locator('.scroller, .rxl-scroller, .ov-scroller').evaluate((scroller, [value, rich]) => {
      const clipboardData = new DataTransfer()
      clipboardData.setData('text/plain', `Changed\t${rich ? 80 : value}`)
      if (rich) clipboardData.setData('text/html', `<table><tr><td>Changed</td><td>${value}</td></tr></table>`)
      scroller.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }))
    }, [number, html] as const)

    for (const html of [false, true]) {
      await paste(999, html)
      await page.screenshot({ path: testInfo.outputPath(html ? 'rich-paste.png' : 'text-paste.png') })
      expect(await call(page, handle, 'getCellValue', 5, 3)).toBeNull()
      expect(await call(page, handle, 'getCellValue', 5, 4)).toBe(50)
      const prompt = page.locator('.ooxml-validation-mask')
      await expect(prompt).toBeVisible()
      await prompt.locator('[data-ok]').click()
    }
    await paste(80, false)
    expect(await call(page, handle, 'getCellValue', 5, 3)).toBe('Changed')
    expect(await call(page, handle, 'getCellValue', 5, 4)).toBe(80)
  })
}

test.describe('数据验证列表下拉 e2e', () => {
  run('Vue', '/', 'canvas.grid-canvas', '.render-area', '__excelViewer')
  run('React', '/react.html', 'canvas.rxl-canvas', '.rxl-render-area', '__excelViewerReact')
  run('Vue2', 'http://localhost:5302/', 'canvas.ov-grid-canvas', '.ov-render-area', '__excelViewerVue2')
})
