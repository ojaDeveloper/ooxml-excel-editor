import { test, expect, type Page } from '@playwright/test'

/** [1..5] 数据行里被筛选隐藏的行数(基于 handle 上的命令式 API)。 */
async function hiddenCount(page: Page, handle: string): Promise<number> {
  return page.evaluate((h) => {
    const v = (window as any)[h]
    const wb = v.getWorkbook(); const s = wb.sheets[v.getActiveSheet()]
    let n = 0
    for (let r = 1; r <= 5; r++) if (s.rows.get(r)?.hidden) n++
    return n
  }, handle)
}

/**
 * 条件筛选跨壳回归。筛选浮层(FilterPopupHost)是框架无关 core DOM,三壳共用,
 * 这里通过命令式 API `applyFilterCondition`(三壳都暴露)验证数字条件/前十项/平均值分支。
 */
function run(label: string, url: string, handle: string) {
  test(`${label}: 数字条件(大于/前十项/高于平均)隐藏行,清除还原`, async ({ page }) => {
    await page.goto(url)
    await page.getByRole('button', { name: 'JSON 示例' }).click() // price 列(col1)= 5999/399/1299/89/599
    await expect(page.locator('canvas')).toBeVisible({ timeout: 20_000 })
    await expect.poll(() => page.evaluate((h) => !!(window as any)[h]?.getWorkbook?.(), handle)).toBe(true)
    // 开自动筛选(表头行 0 + 数据 1..5)
    await page.evaluate((h) => (window as any)[h].toggleAutoFilter(), handle)
    await page.waitForTimeout(100)

    // 数字 > 1000 → 保留 5999/1299,隐藏 399/89/599(3 行)
    await page.evaluate((h) => (window as any)[h].applyFilterCondition(1, { type: 'number', op: 'gt', a: 1000 }), handle)
    await expect.poll(() => hiddenCount(page, handle), '数字>1000 隐藏 3 行').toBe(3)

    // 清除该列条件 → 全部还原
    await page.evaluate((h) => (window as any)[h].applyFilterCondition(1, null), handle)
    await expect.poll(() => hiddenCount(page, handle)).toBe(0)

    // 前十项:最大 2 项(5999/1299)→ 隐藏其余 3 行
    await page.evaluate((h) => (window as any)[h].applyFilterCondition(1, { type: 'top10', bottom: false, percent: false, n: 2 }), handle)
    await expect.poll(() => hiddenCount(page, handle), '前 2 大隐藏 3 行').toBe(3)
    await page.evaluate((h) => (window as any)[h].applyFilterCondition(1, null), handle)
    await expect.poll(() => hiddenCount(page, handle)).toBe(0)

    // 高于平均值(avg=(5999+399+1299+89+599)/5=1677)→ 保留 5999,隐藏 4 行
    await page.evaluate((h) => (window as any)[h].applyFilterCondition(1, { type: 'aboveAvg' }), handle)
    await expect.poll(() => hiddenCount(page, handle), '高于平均隐藏 4 行').toBe(4)
  })
}

test.describe('自动筛选 · 条件筛选 e2e(三壳共用 core 浮层)', () => {
  run('Vue3', '/', '__excelViewer')
  run('React', '/react.html', '__excelViewerReact')
  run('Vue2', 'http://localhost:5302/', '__excelViewerVue2')
})
