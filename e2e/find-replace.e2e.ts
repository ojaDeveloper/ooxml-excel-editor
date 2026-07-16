import { test, expect, type Page } from '@playwright/test'

/**
 * 查找和替换 e2e(1.16.1 重写 —— WPS 对话框 core DOM)。三壳共测同一 core 对话框。
 * 编辑模式写两格 ZZZ → 打开对话框 → 切「替换」页 → 查 ZZZ、替换为 YYY → 全部替换 → 两格变 YYY;undo 回退。
 */
const call = (page: Page, handle: string, fn: string, ...args: unknown[]) =>
  page.evaluate(([h, f, a]) => (window as any)[h][f as string](...(a as unknown[])), [handle, fn, args] as const)

function run(label: string, url: string, canvasSel: string, handle: string) {
  test(`${label}: 对话框「替换」页 全部替换 ZZZ→YYY(两格)+ undo`, async ({ page }) => {
    await page.goto(url)
    await page.getByRole('button', { name: '加载示例' }).click()
    await expect(page.locator(canvasSel)).toBeVisible({ timeout: 20_000 })
    await page.waitForFunction((h) => !!(window as any)[h]?.getWorkbook?.()?.sheets?.length, handle, { timeout: 20_000 })
    await page.locator('.edit-toggle').click() // 编辑模式(替换需 editable)

    // 写种子(避开只读行 A2:E2)
    await call(page, handle, 'editCell', 3, 0, 'ZZZ')
    await call(page, handle, 'editCell', 4, 0, 'ZZZ')

    // 程序化打开查找和替换对话框直达「替换」页(core DOM,三壳同一件)
    await call(page, handle, 'openFindReplaceDialog', 'replace')
    const dlg = page.locator('.ooxml-finddlg')
    await expect(dlg).toBeVisible()
    await dlg.locator('[data-q]').fill('ZZZ')
    await dlg.locator('[data-r]').fill('YYY')
    await dlg.locator('[data-repall]').click()

    expect(await call(page, handle, 'getCellValue', 3, 0)).toBe('YYY')
    expect(await call(page, handle, 'getCellValue', 4, 0)).toBe('YYY')

    await call(page, handle, 'undo') // 全部替换整体单次撤销
    expect(await call(page, handle, 'getCellValue', 3, 0)).toBe('ZZZ')
    expect(await call(page, handle, 'getCellValue', 4, 0)).toBe('ZZZ')
  })
}

test.describe('查找和替换 e2e', () => {
  run('Vue', '/', 'canvas.grid-canvas', '__excelViewer')
  run('React', '/react.html', 'canvas.rxl-canvas', '__excelViewerReact')
  run('Vue2', 'http://localhost:5302/', 'canvas.ov-grid-canvas', '__excelViewerVue2')
})
