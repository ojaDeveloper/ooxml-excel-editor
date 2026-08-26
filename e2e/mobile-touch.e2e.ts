import { test, expect, type Page } from '@playwright/test'

/**
 * 手机端只读查看(1.16.2):双指 pinch 缩放 e2e。
 * 用合成 TouchEvent 在 scroller 上模拟双指张开 → 缩放放大 → 内容变高(spacer 变高)+ 工具栏 % 变大。
 * 单指平移交原生滚动(touch-action: pan-x pan-y),不在此测(原生行为)。
 */
const spacerH = (page: Page) =>
  page.evaluate(() => (document.querySelector('.scroller .spacer') as HTMLElement).offsetHeight)

async function loadSample(page: Page) {
  await page.goto('/')
  await page.getByRole('button', { name: '加载示例' }).click()
  await expect(page.locator('canvas.grid-canvas')).toBeVisible({ timeout: 20_000 })
  await page.waitForFunction(() => (window as any).__excelViewer?.rectOf?.(1, 0) != null, null, { timeout: 20_000 })
}

/** 在 scroller 上派发一组双指 touch 事件(startDist → endDist)。 */
async function pinch(page: Page, startDist: number, endDist: number) {
  await page.evaluate(
    ([sd, ed]) => {
      const el = document.querySelector('.scroller') as HTMLElement
      const r = el.getBoundingClientRect()
      const cx = r.left + r.width / 2
      const cy = r.top + r.height / 2
      const mk = (type: string, dist: number) => {
        const t = (dx: number, id: number) =>
          new Touch({ identifier: id, target: el, clientX: cx + dx, clientY: cy })
        const touches = [t(-dist / 2, 0), t(dist / 2, 1)]
        el.dispatchEvent(new TouchEvent(type, { touches, targetTouches: touches, changedTouches: touches, bubbles: true, cancelable: true }))
      }
      mk('touchstart', sd)
      mk('touchmove', ed)
      // touchend:手指抬起,touches 空
      el.dispatchEvent(new TouchEvent('touchend', { touches: [], targetTouches: [], changedTouches: [], bubbles: true, cancelable: true }))
    },
    [startDist, endDist] as const,
  )
}

test.describe('手机端触屏 · pinch 缩放 e2e', () => {
  test('双指张开 → 放大(内容变高);双指收拢 → 缩小(内容变矮)', async ({ page }) => {
    await loadSample(page)
    const base = await spacerH(page)

    // 张开(100 → 200,约 2x)→ 放大 → spacer 变高
    await pinch(page, 100, 200)
    await expect.poll(() => spacerH(page), '双指张开应放大内容').toBeGreaterThan(base)
    const zoomedIn = await spacerH(page)

    // 收拢(200 → 80)→ 缩小 → spacer 变矮
    await pinch(page, 200, 80)
    await expect.poll(() => spacerH(page), '双指收拢应缩小内容').toBeLessThan(zoomedIn)
  })
})
