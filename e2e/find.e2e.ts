import { test, expect, type Page } from '@playwright/test'

async function loadSample(page: Page) {
  await page.goto('/')
  await page.getByRole('button', { name: '加载示例' }).click()
  await expect(page.locator('canvas.grid-canvas')).toBeVisible({ timeout: 20_000 })
  await page.waitForFunction(
    () => {
      const c = document.querySelector('canvas.grid-canvas') as HTMLCanvasElement | null
      if (!c || !c.width) return false
      const ctx = c.getContext('2d')!
      const d = ctx.getImageData(0, 0, Math.min(c.width, 300), Math.min(c.height, 300)).data
      for (let i = 0; i < d.length; i += 4) if (d[i] < 248 || d[i + 1] < 248 || d[i + 2] < 248) return true
      return false
    },
    null,
    { timeout: 20_000 },
  )
}

test.describe('查找和替换对话框 e2e(1.16.1 · WPS 1:1 · core DOM)', () => {
  test('Ctrl+F 打开 → 命中计数 / 无结果 / 上下导航 / 全部查找 / 通配符 / Esc 关闭', async ({ page }) => {
    await loadSample(page)
    await page.locator('.scroller').click() // 聚焦网格,Ctrl+F 才会被根容器捕获
    await page.keyboard.press('Control+f')

    const dlg = page.locator('.ooxml-finddlg')
    await expect(dlg).toBeVisible()

    // 存在的词(列头)→ "第 x 个,共 N 个"
    await dlg.locator('[data-q]').fill('产品')
    await expect(dlg.locator('[data-count]')).toHaveText(/^第 \d+ 个,共 \d+ 个$/)

    // 不存在的词 → 无结果
    await dlg.locator('[data-q]').fill('zz不存在的词zz')
    await expect(dlg.locator('[data-count]')).toHaveText('无结果')

    // 多命中词("9" 命中多个单价单元格)→ 下一个推进当前项
    await dlg.locator('[data-q]').fill('9')
    const txt = await dlg.locator('[data-count]').innerText()
    const m = txt.match(/^第 (\d+) 个,共 (\d+) 个$/)
    expect(m).not.toBeNull()
    const total = Number(m![2])
    expect(total).toBeGreaterThan(0)
    if (total >= 2) {
      await dlg.locator('[data-next]').click()
      await expect(dlg.locator('[data-count]')).toHaveText(`第 2 个,共 ${total} 个`)
      await dlg.locator('[data-prev]').click()
      await expect(dlg.locator('[data-count]')).toHaveText(`第 1 个,共 ${total} 个`)

      // 全部查找 → 结果表列出全部命中(行数 = total)
      await dlg.locator('[data-findall]').click()
      await expect(dlg.locator('[data-gi]')).toHaveCount(total)
      // 点结果第 2 行 → 跳到该命中(计数变 2/N)
      await dlg.locator('[data-gi]').nth(1).click()
      await expect(dlg.locator('[data-count]')).toHaveText(`第 2 个,共 ${total} 个`)
    }

    // 通配符:'产*' 整格匹配应命中'产品'
    await dlg.locator('[data-q]').fill('产*')
    await dlg.locator('[data-wild]').check()
    await dlg.locator('[data-whole]').check()
    await expect(dlg.locator('[data-count]')).toHaveText(/共 [1-9]\d* 个$/)

    // Esc 关闭(焦点在对话框内)
    await dlg.locator('[data-q]').press('Escape')
    await expect(dlg).toBeHidden()
  })

  test('三壳:openFindReplaceDialog 打开同一 core 对话框(1:1)', async ({ page }) => {
    for (const [url, canvas, handle] of [
      ['/', 'canvas.grid-canvas', '__excelViewer'],
      ['/react.html', 'canvas.rxl-canvas', '__excelViewerReact'],
      ['http://localhost:5302/', 'canvas.ov-grid-canvas', '__excelViewerVue2'],
    ] as const) {
      await page.goto(url)
      await page.getByRole('button', { name: '加载示例' }).click()
      await expect(page.locator(canvas)).toBeVisible({ timeout: 20_000 })
      await page.waitForFunction((h) => !!(window as any)[h]?.getWorkbook?.(), handle, { timeout: 20_000 })
      await page.evaluate((h) => (window as any)[h].openFindReplaceDialog('find'), handle)
      await expect(page.locator('.ooxml-finddlg')).toBeVisible({ timeout: 5000 })
      await expect(page.locator('.ooxml-finddlg [data-q]')).toBeVisible()
      await page.locator('.ooxml-finddlg [data-close]').click()
      await expect(page.locator('.ooxml-finddlg')).toBeHidden()
    }
  })
})
