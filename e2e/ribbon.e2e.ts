import { test, expect } from '@playwright/test'
import { loadSample } from './helpers'

test.describe('WPS 式选项卡 Ribbon(工具板块 · 分组面板)', () => {
  test('开启 Ribbon → 出现板块 tab 条 + WPS 分组面板 + 切换板块换工具', async ({ page }) => {
    await page.setViewportSize({ width: 1680, height: 820 })
    await loadSample(page)
    await page.getByRole('checkbox', { name: 'Ribbon' }).check()

    const tabs = page.locator('.ribbon-tabs')
    await expect(tabs).toBeVisible()
    // 七个板块 tab
    for (const name of ['开始', '插入', '页面', '公式', '数据', '审阅', '视图']) {
      await expect(tabs.getByRole('tab', { name })).toBeVisible()
    }
    // WPS 分组面板 + 组名(剪贴板/字体/对齐方式…)
    const panel = page.locator('.ribbon-panel')
    await expect(panel).toBeVisible()
    await expect(page.locator('.rb-group-name', { hasText: '剪贴板' })).toBeVisible()
    await expect(page.locator('.rb-group-name', { hasText: '字体' })).toBeVisible()

    // 默认「开始」→ 含「格式刷」
    await expect(panel.getByRole('button', { name: /格式刷/ })).toBeVisible()
    // 切到「插入」→ 出现「图片工具」,不再有「格式刷」
    await tabs.getByRole('tab', { name: '插入' }).click()
    await expect(panel.getByRole('button', { name: /图片工具/ })).toBeVisible()
    await expect(panel.getByRole('button', { name: /格式刷/ })).toHaveCount(0)
  })

  test('字体组:加粗小按钮 toggle active(需编辑模式)', async ({ page }) => {
    await page.setViewportSize({ width: 1680, height: 820 })
    await loadSample(page)
    await page.getByRole('checkbox', { name: 'Ribbon' }).check()
    const editChk = page.getByRole('checkbox', { name: '编辑模式' })
    await editChk.check()
    await expect(editChk).toBeChecked()
    // 开启 editable 会异步清空选区,poll 重设直到生效
    await expect
      .poll(async () => {
        await page.evaluate(() => (window as any).__excelViewer.setSelection({ top: 2, left: 1, bottom: 2, right: 1 }))
        return page.evaluate(() => !!(window as any).__excelViewer.getSelection())
      })
      .toBe(true)

    const boldBtn = page.locator('.ribbon-panel').getByRole('button', { name: '加粗' })
    await expect(boldBtn).toBeVisible()
    await expect(boldBtn).toBeEnabled()
    await boldBtn.click()
    await expect(boldBtn).toHaveClass(/active/)
    await boldBtn.click()
    await expect(boldBtn).not.toHaveClass(/active/)
  })

  test('样式组:表格样式 → 绿色(下拉透出不被裁 + 应用)', async ({ page }) => {
    await page.setViewportSize({ width: 1680, height: 820 })
    await loadSample(page)
    await page.getByRole('checkbox', { name: 'Ribbon' }).check()
    await page.getByRole('checkbox', { name: '编辑模式' }).check()
    await expect
      .poll(async () => {
        await page.evaluate(() => (window as any).__excelViewer.setSelection({ top: 1, left: 0, bottom: 6, right: 4 }))
        return page.evaluate(() => !!(window as any).__excelViewer.getSelection())
      })
      .toBe(true)
    // 打开「表格样式」画廊(浅色/中等深浅/深色 × 多色),点第一个「绿色」(浅色档)
    await page.locator('.ribbon-panel').getByRole('button', { name: /表格样式/ }).click()
    await page.getByRole('button', { name: '绿色', exact: true }).first().click()
    // 表头(1,0)加粗生效
    await expect
      .poll(() => page.evaluate(() => (window as any).__excelViewer.getCellSnapshot(1, 0)?.style?.font?.bold ?? false))
      .toBe(true)
  })

  test('编辑组:填充 ▾ → 向下填充(公式相对引用自动偏移)', async ({ page }) => {
    await page.setViewportSize({ width: 1680, height: 820 })
    await loadSample(page)
    await page.getByRole('checkbox', { name: 'Ribbon' }).check()
    await page.getByRole('checkbox', { name: '编辑模式' }).check()
    await page.waitForTimeout(400)
    // F2 放公式 =B2*2
    await page.evaluate(() => { const V = (window as any).__excelViewer; V.setSelection({ top: 1, left: 5, bottom: 1, right: 5 }); V.editCell(1, 5, '=B2*2') })
    // poll 确保选区 F2:F4 生效(editable 会异步清选区)
    await expect
      .poll(async () => {
        await page.evaluate(() => (window as any).__excelViewer.setSelection({ top: 1, left: 5, bottom: 3, right: 5 }))
        return page.evaluate(() => { const s = (window as any).__excelViewer.getSelection(); return !!s && s.bottom === 3 })
      })
      .toBe(true)
    // 填充 ▾ → 向下填充(用 title 精确定位,避开「填充色」)
    await page.locator('.ribbon-panel .rb-btn[title^="填充(值"]').click()
    await page.getByRole('button', { name: '向下填充', exact: true }).click()
    await expect
      .poll(() => page.evaluate(() => (window as any).__excelViewer.getWorkbook().sheets[0].cells.get('2:5')?.formula))
      .toBe('=B3*2')
    await expect
      .poll(() => page.evaluate(() => (window as any).__excelViewer.getWorkbook().sheets[0].cells.get('3:5')?.formula))
      .toBe('=B4*2')
  })

  test('编辑组:快速填充(Ctrl+E)按样例推断左侧源列变换', async ({ page }) => {
    await page.setViewportSize({ width: 1680, height: 820 })
    await loadSample(page)
    await page.getByRole('checkbox', { name: 'Ribbon' }).check()
    await page.getByRole('checkbox', { name: '编辑模式' }).check()
    await page.waitForTimeout(400)
    // 源列 K(col 10)放全名,目标列 L(col 11)首行给样例「首名」
    await page.evaluate(() => {
      const V = (window as any).__excelViewer
      V.editCell(20, 10, 'john smith'); V.editCell(21, 10, 'mary jane'); V.editCell(22, 10, 'al bert')
      V.editCell(20, 11, 'john')
    })
    // 选中目标列样例格 L21(col 11);editable 异步清选区 → poll 重设
    await expect
      .poll(async () => {
        await page.evaluate(() => (window as any).__excelViewer.setSelection({ top: 20, left: 11, bottom: 20, right: 11 }))
        return page.evaluate(() => { const s = (window as any).__excelViewer.getSelection(); return !!s && s.left === 11 })
      })
      .toBe(true)
    await page.locator('.ribbon-panel .rb-btn[title^="快速填充"]').click()
    await expect
      .poll(() => page.evaluate(() => (window as any).__excelViewer.getWorkbook().sheets[0].cells.get('21:11')?.raw))
      .toBe('mary')
    await expect
      .poll(() => page.evaluate(() => (window as any).__excelViewer.getWorkbook().sheets[0].cells.get('22:11')?.raw))
      .toBe('al')
  })

  test('插入组:图片 → 模式单选 keepOpen + 浮动插入渲染出 overlay <img>', async ({ page }) => {
    await page.setViewportSize({ width: 1680, height: 820 })
    await loadSample(page)
    await page.getByRole('checkbox', { name: 'Ribbon' }).check()
    await page.getByRole('checkbox', { name: '编辑模式' }).check()
    await page.locator('.ribbon-tabs').getByRole('tab', { name: '插入' }).click()

    // 图片下拉:模式单选 keepOpen —— 点「嵌入到单元格」菜单不关 + 选中态即时切换
    await page.locator('.ribbon-panel .rb-btn[title^="插入图片"]').click()
    const menu = page.locator('.tb-menu')
    await expect(menu).toBeVisible()
    await menu.getByRole('button', { name: '嵌入到单元格' }).click()
    await expect(menu).toBeVisible() // keepOpen:没关
    await expect(menu.getByRole('button', { name: '嵌入到单元格' })).toHaveClass(/active/) // 选中态切过去
    await menu.getByRole('button', { name: '浮动式图片' }).click() // 切回浮动
    await page.keyboard.press('Escape')

    // 浮动插入(走 API 避开原生文件框)→ overlay <img> 出现(此前 render 只 position 不 build → 不显示)
    const before = await page.locator('.ov img').count()
    await page.evaluate(async () => {
      const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
      const blob = await (await fetch(PNG)).blob()
      await (window as any).__excelViewer.insertImageBlob(blob, 'float', { row: 3, col: 3 })
    })
    await expect.poll(() => page.locator('.ov img').count()).toBe(before + 1)
  })

  test('插入组:浮动图右键 → WPS 图片菜单(嵌入/预览/重置/删除)+ 删除生效', async ({ page }) => {
    await page.setViewportSize({ width: 1680, height: 820 })
    await loadSample(page)
    await page.getByRole('checkbox', { name: '编辑模式' }).check()
    await page.waitForTimeout(300)
    await page.evaluate(async () => {
      const c = document.createElement('canvas'); c.width = 80; c.height = 60
      const g = c.getContext('2d')!; g.fillStyle = 'red'; g.fillRect(0, 0, 80, 60)
      const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), 'image/png'))
      await (window as any).__excelViewer.insertImageBlob(blob, 'float', { row: 5, col: 3 }) // 正文区(避开冻结)
    })
    const img = page.locator('.ov img').last()
    await expect(img).toBeVisible()
    const box = (await img.boundingBox())!
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: 'right' }) // 右键图片中心
    const menu = page.locator('.ooxml-context-menu')
    await expect(menu).toBeVisible()
    await expect(menu).toContainText('图片嵌入到单元格')
    await expect(menu).toContainText('图片预览')
    await expect(menu).toContainText('删除图片')
    const cnt = await page.evaluate(() => (window as any).__excelViewer.getImages().length)
    await menu.getByText('删除图片').click()
    await expect
      .poll(() => page.evaluate(() => (window as any).__excelViewer.getImages().length))
      .toBe(cnt - 1)
  })

  test('插入组:浮动图选中 → 8 控制点 → 拖右下角 resize 变大', async ({ page }) => {
    await page.setViewportSize({ width: 1680, height: 820 })
    await loadSample(page)
    await page.getByRole('checkbox', { name: '编辑模式' }).check()
    await page.waitForTimeout(300)
    await page.evaluate(async () => {
      const c = document.createElement('canvas'); c.width = 100; c.height = 80
      const g = c.getContext('2d')!; g.fillStyle = 'red'; g.fillRect(0, 0, 100, 80)
      const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), 'image/png'))
      await (window as any).__excelViewer.insertImageBlob(blob, 'float', { row: 6, col: 3 }) // 正文区
    })
    const img = page.locator('.ov img').last()
    await expect(img).toBeVisible()
    const b0 = (await img.boundingBox())!
    // 点选图片 → 选框 + 8 控制点
    await page.mouse.click(b0.x + b0.width / 2, b0.y + b0.height / 2)
    await expect(page.locator('.ov-img-selbox')).toBeVisible()
    await expect(page.locator('.ov-img-handle')).toHaveCount(8)
    // 拖右下角(se)控制点 +50,+40 → 变大
    await page.mouse.move(b0.x + b0.width, b0.y + b0.height)
    await page.mouse.down()
    await page.mouse.move(b0.x + b0.width + 50, b0.y + b0.height + 40, { steps: 6 })
    await page.mouse.up()
    const b1 = (await img.boundingBox())!
    expect(b1.width, '宽变大 ~+50').toBeGreaterThan(b0.width + 30)
    expect(b1.height, '高变大 ~+40').toBeGreaterThan(b0.height + 25)
  })

  test('插入组:浮动图旋转 — 右键菜单 90° + 旋转柄自由旋转 + 渲染 transform', async ({ page }) => {
    await page.setViewportSize({ width: 1680, height: 820 })
    await loadSample(page)
    await page.getByRole('checkbox', { name: '编辑模式' }).check()
    await page.waitForTimeout(300)
    await page.evaluate(async () => {
      const c = document.createElement('canvas'); c.width = 100; c.height = 80
      const g = c.getContext('2d')!; g.fillStyle = 'red'; g.fillRect(0, 0, 100, 80)
      const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), 'image/png'))
      await (window as any).__excelViewer.insertImageBlob(blob, 'float', { row: 6, col: 3 })
    })
    const img = page.locator('.ov img').last()
    const b0 = (await img.boundingBox())!
    // 选中 → 出现旋转柄
    await page.mouse.click(b0.x + b0.width / 2, b0.y + b0.height / 2)
    await expect(page.locator('.ov-img-rotate')).toBeVisible()
    // API 右转 90° → rotation=90 + img 有 transform
    await page.evaluate(() => (window as any).__excelViewer.rotateImage(0, 90))
    expect(await page.evaluate(() => (window as any).__excelViewer.getImages()[0].rotation)).toBe(90)
    await expect(page.locator('.ov-img-wrap').last()).not.toHaveCSS('transform', 'none') // 旋转施于外层容器
    // 复位后用旋转柄自由旋转:拖到图心右侧 → ~90°
    await page.evaluate(() => (window as any).__excelViewer.setImageRotation(0, 0))
    const cx = b0.x + b0.width / 2, cy = b0.y + b0.height / 2
    const rh = (await page.locator('.ov-img-rotate').boundingBox())!
    await page.mouse.move(rh.x + rh.width / 2, rh.y + rh.height / 2)
    await page.mouse.down()
    await page.mouse.move(cx + 120, cy, { steps: 8 }) // 柄拖到中心正右方 → 顺时针 90°
    await page.mouse.up()
    const rot = await page.evaluate(() => (window as any).__excelViewer.getImages()[0].rotation)
    expect(rot, '自由旋转 ~90°').toBeGreaterThan(60)
    expect(rot).toBeLessThan(120)
  })

  test('插入组:浮动图裁剪 — setImageCrop 渲染裁切 + 进入裁剪拖控制点', async ({ page }) => {
    await page.setViewportSize({ width: 1680, height: 820 })
    await loadSample(page)
    await page.getByRole('checkbox', { name: '编辑模式' }).check()
    await page.waitForTimeout(300)
    await page.evaluate(async () => {
      const c = document.createElement('canvas'); c.width = 100; c.height = 80
      const g = c.getContext('2d')!; g.fillStyle = 'red'; g.fillRect(0, 0, 100, 80)
      const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), 'image/png'))
      await (window as any).__excelViewer.insertImageBlob(blob, 'float', { row: 6, col: 3 })
    })
    const img = page.locator('.ov img').last()
    const wrap = page.locator('.ov-img-wrap').last()
    const wb0 = (await wrap.boundingBox())!
    await page.mouse.click(wb0.x + wb0.width / 2, wb0.y + wb0.height / 2) // 选中
    // API 裁左 20% → crop.l=0.2 + 里层 img 放大到 125%(比容器宽)
    await page.evaluate(() => (window as any).__excelViewer.setImageCrop(0, { l: 0.2, t: 0, r: 0, b: 0 }))
    expect(await page.evaluate(() => (window as any).__excelViewer.getImages()[0].crop.l)).toBeCloseTo(0.2, 2)
    const ib = (await img.boundingBox())!
    const wb = (await wrap.boundingBox())!
    expect(ib.width, '里层 img 放大(125%)比容器宽').toBeGreaterThan(wb.width + 5)
    // 进入裁剪模式 → 拖右边(e)控制点向内 → 右侧裁剪增大
    await page.evaluate(() => { const v = (window as any).__excelViewer; v.setImageCrop(0, undefined); v.enterImageCrop(0) })
    const eX = wb0.x + wb0.width, eY = wb0.y + wb0.height / 2
    await page.mouse.move(eX, eY)
    await page.mouse.down()
    await page.mouse.move(eX - 30, eY, { steps: 5 }) // 右边内拖 30px(容器 100px)→ 裁 ~0.3
    await page.mouse.up()
    const cr = await page.evaluate(() => (window as any).__excelViewer.getImages()[0].crop?.r ?? 0)
    expect(cr, '右侧裁剪 ~0.3').toBeGreaterThan(0.15)
  })

  test('插入组:超大图(>1MB)→ 弹压缩提示 → 压缩后插入(体积变小)', async ({ page }) => {
    await page.setViewportSize({ width: 1680, height: 820 })
    await loadSample(page)
    await page.getByRole('checkbox', { name: 'Ribbon' }).check()
    await page.getByRole('checkbox', { name: '编辑模式' }).check()
    await page.locator('.ribbon-tabs').getByRole('tab', { name: '插入' }).click()
    // 在页面里造一张 >1MB 的噪声 PNG(噪声不压缩 → 体积大),取字节
    const bytes: number[] = await page.evaluate(async () => {
      const c = document.createElement('canvas'); c.width = 1400; c.height = 1100
      const g = c.getContext('2d')!
      const d = g.createImageData(c.width, c.height)
      for (let i = 0; i < d.data.length; i += 4) {
        d.data[i] = (Math.random() * 256) | 0 // 真随机噪声 → 不可压缩 → PNG 体积大 >1MB
        d.data[i + 1] = (Math.random() * 256) | 0
        d.data[i + 2] = (Math.random() * 256) | 0
        d.data[i + 3] = 255
      }
      g.putImageData(d, 0, 0)
      const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), 'image/png'))
      return Array.from(new Uint8Array(await blob.arrayBuffer()))
    })
    expect(bytes.length, '造出的图应 >1MB').toBeGreaterThan(1024 * 1024)
    // 走 图片 → 本地图片 → 文件选择器
    await page.locator('.ribbon-panel .rb-btn[title^="插入图片"]').click()
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.locator('.tb-menu').getByRole('button', { name: '本地图片(P)' }).click(),
    ])
    await chooser.setFiles({ name: 'big.png', mimeType: 'image/png', buffer: Buffer.from(bytes) })
    // 弹压缩提示 → 点「压缩」
    const card = page.locator('.ooxml-image-oversize-card')
    await expect(card).toBeVisible()
    await card.getByRole('button', { name: '压缩' }).click()
    // 插入成功 + 存储字节比原图小(确实压了)
    await expect
      .poll(() => page.evaluate(() => (window as any).__excelViewer.getImages().length))
      .toBeGreaterThan(0)
    const storedBytes = await page.evaluate(() => (window as any).__excelViewer.getImages()[0].bytes?.length ?? 0)
    expect(storedBytes, '压缩后体积应小于原图').toBeLessThan(bytes.length)
    expect(storedBytes).toBeGreaterThan(0)
  })

  test('插入组:图片 → 本地图片(真实文件选择器)→ 浮动图可见渲染', async ({ page }) => {
    await page.setViewportSize({ width: 1680, height: 820 })
    await loadSample(page)
    await page.getByRole('checkbox', { name: 'Ribbon' }).check()
    await page.getByRole('checkbox', { name: '编辑模式' }).check()
    await expect
      .poll(async () => {
        await page.evaluate(() => (window as any).__excelViewer.setSelection({ top: 3, left: 3, bottom: 3, right: 3 }))
        return page.evaluate(() => !!(window as any).__excelViewer.getSelection())
      })
      .toBe(true)
    await page.locator('.ribbon-tabs').getByRole('tab', { name: '插入' }).click()
    await page.locator('.ribbon-panel .rb-btn[title^="插入图片"]').click()
    const before = await page.locator('.ov img').count()
    // 走真实「本地图片」→ 系统文件选择器
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.locator('.tb-menu').getByRole('button', { name: '本地图片(P)' }).click(),
    ])
    const RED_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')
    await chooser.setFiles({ name: 'red.png', mimeType: 'image/png', buffer: RED_PNG })
    // 浮动图 <img> 出现、可见(测试 PNG 是 1×1,按原图尺寸渲染;尺寸相关断言见「原图尺寸」用例)
    await expect.poll(() => page.locator('.ov img').count()).toBe(before + 1)
    await expect(page.locator('.ov img').last()).toBeVisible()
  })

  test('插入组:冻结表里浮动图拖到正文区 → 落 main 象限全尺寸可见(不被冻结角裁死)', async ({ page }) => {
    await page.setViewportSize({ width: 1680, height: 820 })
    await loadSample(page) // 样例冻结 xSplit=1 ySplit=2
    await page.getByRole('checkbox', { name: '编辑模式' }).check()
    await page.waitForTimeout(300)
    await page.evaluate(async () => {
      const v = (window as any).__excelViewer
      const c = document.createElement('canvas'); c.width = 120; c.height = 90
      const g = c.getContext('2d')!; g.fillStyle = 'red'; g.fillRect(0, 0, 120, 90)
      const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), 'image/png'))
      await v.insertImageBlob(blob, 'float', { row: 0, col: 0 }) // A1:落在冻结角(用户场景)
      v.moveImage(0, 260, 220) // 拖到正文区(moveImage 与真实拖拽同走 setImageRect + render[position],不 rebuild)
    })
    // 修复前:拖拽只走 position() 不 rebuild,象限停留在冻结角(1列×2行)→ overflow 裁掉,拖不出去
    const img = page.locator('.ov img').last()
    await expect(img).toBeVisible()
    const box = await img.boundingBox()
    expect(box, '拖动后浮动图应仍可见').toBeTruthy()
    expect(box!.width, '全尺寸 ~120,未被冻结角裁成小条').toBeGreaterThan(100)
    expect(box!.height, '全尺寸 ~90').toBeGreaterThan(70)
    // 落点在正文区(远离左上冻结角)
    expect(box!.x, '已拖出冻结角').toBeGreaterThan(150)
  })

  test('插入组:浮动图拖进冻结区 → 跨界图仍落 main 象限(不被冻结角 overflow 裁成左上角)', async ({ page }) => {
    await page.setViewportSize({ width: 1680, height: 820 })
    await loadSample(page) // 样例冻结 xSplit=1 ySplit=2
    await page.getByRole('checkbox', { name: '编辑模式' }).check()
    await page.waitForTimeout(300)
    await page.evaluate(async () => {
      const v = (window as any).__excelViewer
      const c = document.createElement('canvas'); c.width = 120; c.height = 90
      const g = c.getContext('2d')!; g.fillStyle = 'blue'; g.fillRect(0, 0, 120, 90)
      const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), 'image/png'))
      await v.insertImageBlob(blob, 'float', { row: 5, col: 3 })
      v.moveImage(0, 2, 2) // 拖到左上,top-left 落进冻结角(用户报告场景:只剩左上角)
    })
    // 修复前:跨界图 top-left 一进冻结带就被判进极小的 corner 象限(1列×2行)→ overflow:hidden 裁成左上角小块。
    // 修复后:整幅未纳入冻结带 → 归 main,由 main 象限在分割线处自然裁剪,图整体可见。
    const clip = await page.evaluate(() => {
      const imgs = document.querySelectorAll('.ov img')
      const wrap = imgs[imgs.length - 1].parentElement! // ov-img-wrap
      const quad = wrap.parentElement! // 所在象限容器
      return { w: quad.clientWidth, h: quad.clientHeight }
    })
    expect(clip.w, '跨界图应落宽 main 象限,而非窄冻结角').toBeGreaterThan(200)
    expect(clip.h, '跨界图应落高 main 象限,而非矮冻结角').toBeGreaterThan(200)
  })

  test('内嵌图格:嵌入后双击/键入不进文本编辑、图不丢失(当图片对象)', async ({ page }) => {
    await page.setViewportSize({ width: 1680, height: 820 })
    await loadSample(page)
    await page.getByRole('checkbox', { name: '编辑模式' }).check()
    await page.waitForTimeout(300)
    // A/B 对照:同一格 (5,3) 嵌图前可编辑、嵌图后被守卫挡住 —— 证明是 dispImgId 守卫而非只读
    const before = await page.evaluate(() => {
      const v = (window as any).__excelViewer
      const ok = v.beginEdit(5, 3) // 嵌图前:可进编辑
      v.cancelEdit()
      return ok
    })
    expect(before, '嵌图前该格可编辑').toBe(true)
    await page.evaluate(async () => {
      const v = (window as any).__excelViewer
      const c = document.createElement('canvas'); c.width = 80; c.height = 60
      const g = c.getContext('2d')!; g.fillStyle = 'green'; g.fillRect(0, 0, 80, 60)
      const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), 'image/png'))
      await v.insertImageBlob(blob, 'float', { row: 5, col: 3 })
      v.convertImageToCellAuto(0) // 就近嵌入 → (5,3) 变 DISPIMG 内嵌图格
    })
    // 该格已是 DISPIMG 内嵌图(editText 是 =DISPIMG,证明模型里有图)。getCellEditString() 读活动格,先选中 (5,3)。
    const edit1 = await page.evaluate(() => {
      const v = (window as any).__excelViewer
      v.setSelection({ top: 5, left: 3, bottom: 5, right: 3 })
      return v.getCellEditString() as string
    })
    expect(edit1).toContain('DISPIMG')
    // 程序化 beginEdit 被守卫拒(覆盖双击/F2/键入三入口)
    expect(await page.evaluate(() => (window as any).__excelViewer.beginEdit(5, 3))).toBe(false)
    // 真·双击该格 → 不弹文本编辑器
    const box = (await page.locator('.render-area').boundingBox())!
    const rect = (await page.evaluate(() => (window as any).__excelViewer.rectOf(5, 3))) as { x: number; y: number; w: number; h: number }
    await page.mouse.dblclick(box.x + rect.x + rect.w / 2, box.y + rect.y + rect.h / 2)
    await page.waitForTimeout(150)
    expect(await page.locator('textarea.ooxml-cell-editor').count(), '内嵌图格双击不进编辑').toBe(0)
    // 键入可打印键也不进编辑
    await page.keyboard.press('a')
    await page.waitForTimeout(100)
    expect(await page.locator('textarea.ooxml-cell-editor').count(), '内嵌图格键入不进编辑').toBe(0)
    // 图仍在(dispImgId/公式未被毁);选中 (5,3) 再读活动格 editText
    expect(await page.evaluate(() => {
      const v = (window as any).__excelViewer
      v.setSelection({ top: 5, left: 3, bottom: 5, right: 3 })
      return v.getCellEditString() as string
    })).toContain('DISPIMG')
  })

  test('公式/数值格:双击播种为可编辑串(=公式 / 原始数字),空提交不毁公式/数值', async ({ page }) => {
    await page.setViewportSize({ width: 1680, height: 820 })
    await loadSample(page)
    await page.getByRole('checkbox', { name: '编辑模式' }).check()
    await page.waitForTimeout(200)
    const box = (await page.locator('.render-area').boundingBox())!
    const dbl = async (r: number, c: number) => {
      await page.evaluate(([rr, cc]) => (window as any).__excelViewer.setSelection({ top: rr, left: cc, bottom: rr, right: cc }), [r, c])
      const rect = (await page.evaluate(([rr, cc]) => (window as any).__excelViewer.rectOf(rr, cc), [r, c])) as { x: number; y: number; w: number; h: number }
      await page.mouse.dblclick(box.x + rect.x + rect.w / 2, box.y + rect.y + rect.h / 2)
    }
    // (2,3) = 金额,公式 B3*C3 + 货币格式 → 编辑框应显示 =公式(而非结果 ¥…)
    await dbl(2, 3)
    const fEditor = page.locator('textarea.ooxml-cell-editor')
    await expect(fEditor).toBeVisible()
    expect((await fEditor.inputValue()).startsWith('='), '公式格播种应为 =公式').toBe(true)
    await fEditor.press('Enter') // 空提交(未改;Enter 后活动格下移,故重新选中 (2,3) 再读)
    await expect(fEditor).toBeHidden()
    expect(await page.evaluate(() => {
      const v = (window as any).__excelViewer
      v.setSelection({ top: 2, left: 3, bottom: 2, right: 3 })
      return v.getCellEditString() as string
    }), '公式存活').toMatch(/^=/)

    // (2,1) = 单价,数值 + 货币格式 → 编辑框应显示原始数字(不含 ¥、逗号)
    await dbl(2, 1)
    const nEditor = page.locator('textarea.ooxml-cell-editor')
    await expect(nEditor).toBeVisible()
    const nv = await nEditor.inputValue()
    expect(nv, '数值格播种应为原始数字').not.toContain('¥')
    expect(Number.isNaN(Number(nv)), '播种串应是可 parse 的数字').toBe(false)
    await nEditor.press('Enter') // 空提交(未改)
    await expect(nEditor).toBeHidden()
    expect(typeof (await page.evaluate(() => (window as any).__excelViewer.getCellValue(2, 1))), '数值仍是 number 未变文本').toBe('number')
  })

  test('页面组:页面设置对话框 → 改横向 → 应用 + 撤销', async ({ page }) => {
    await page.setViewportSize({ width: 1680, height: 820 })
    await loadSample(page)
    await page.getByRole('checkbox', { name: 'Ribbon' }).check()
    await page.getByRole('checkbox', { name: '编辑模式' }).check()
    await page.locator('.ribbon-tabs').getByRole('tab', { name: '页面' }).click()
    await page.locator('.ribbon-panel').getByRole('button', { name: /页面设置/ }).click()
    await expect(page.locator('.ooxml-pagesetup-card')).toBeVisible()
    await page.locator('.ooxml-pagesetup-card input[data-ori="landscape"]').check()
    await page.locator('.ooxml-pagesetup-card').getByRole('button', { name: '确定' }).click()
    await expect
      .poll(() => page.evaluate(() => (window as any).__excelViewer.getPageSetup()?.orientation))
      .toBe('landscape')
    await page.evaluate(() => (window as any).__excelViewer.undo())
    await expect
      .poll(() => page.evaluate(() => (window as any).__excelViewer.getPageSetup()?.orientation))
      .toBe('portrait')
  })

  test('页面组:WPS 独立下拉 → 纸张方向/纸张大小/页边距/打印缩放 直接生效(不开对话框)', async ({ page }) => {
    await page.setViewportSize({ width: 1680, height: 820 })
    await loadSample(page)
    await page.getByRole('checkbox', { name: 'Ribbon' }).check()
    await page.getByRole('checkbox', { name: '编辑模式' }).check()
    await page.locator('.ribbon-tabs').getByRole('tab', { name: '页面' }).click()
    const panel = page.locator('.ribbon-panel')
    const ps = () => page.evaluate(() => (window as any).__excelViewer.getPageSetup())

    // 纸张方向 ▾ → 横向
    await panel.getByRole('button', { name: /纸张方向/ }).click()
    await page.locator('.tb-menu').getByRole('button', { name: '横向' }).click()
    await expect.poll(async () => (await ps())?.orientation).toBe('landscape')

    // 纸张大小 ▾ → A3
    await panel.getByRole('button', { name: /纸张大小/ }).click()
    await page.locator('.tb-menu').getByRole('button', { name: 'A3' }).click()
    await expect.poll(async () => (await ps())?.paperFormat).toBe('a3')

    // 页边距 ▾ → 窄(左右 6mm)
    await panel.getByRole('button', { name: /页边距/ }).click()
    await page.locator('.tb-menu').getByRole('button', { name: '窄' }).click()
    await expect.poll(async () => (await ps())?.margins?.left).toBe(6)

    // 打印缩放 ▾ → 将整个工作表打印在一页(fitToPage)
    await panel.getByRole('button', { name: /打印缩放/ }).click()
    await page.locator('.tb-menu').getByRole('button', { name: '将整个工作表打印在一页' }).click()
    await expect.poll(async () => (await ps())?.fitToPage).toBe(true)

    // 撤销一步 → 回退最后一次(fitToPage)
    await page.evaluate(() => (window as any).__excelViewer.undo())
    await expect.poll(async () => (await ps())?.fitToPage).not.toBe(true)
  })

  test('页面组:打印网格线 / 打印行号列标 切换 → 入 pageSetup + active 态 + 撤销(批 B)', async ({ page }) => {
    await page.setViewportSize({ width: 1680, height: 820 })
    await loadSample(page)
    await page.getByRole('checkbox', { name: 'Ribbon' }).check()
    await page.getByRole('checkbox', { name: '编辑模式' }).check()
    await page.locator('.ribbon-tabs').getByRole('tab', { name: '页面' }).click()
    const panel = page.locator('.ribbon-panel')
    const ps = () => page.evaluate(() => (window as any).__excelViewer.getPageSetup())

    const gl = panel.getByRole('button', { name: /打印网格线/ })
    await gl.click()
    await expect.poll(async () => (await ps())?.printGridLines).toBe(true)
    await expect(gl, '开启后按钮 active').toHaveClass(/active/)

    const hd = panel.getByRole('button', { name: /打印行号列标/ })
    await hd.click()
    await expect.poll(async () => (await ps())?.printHeadings).toBe(true)

    // 再点一次网格线 → 关
    await gl.click()
    await expect.poll(async () => (await ps())?.printGridLines).toBe(false)

    // 撤销 → 回退最后一次(网格线关→重新为 true)
    await page.evaluate(() => (window as any).__excelViewer.undo())
    await expect.poll(async () => (await ps())?.printGridLines).toBe(true)
  })

  test('开始组:冻结 WPS 1:1 —— 6 项动态标签 + 只冻行/列 + 冻结表头 + 悬停高亮预览', async ({ page }) => {
    await page.setViewportSize({ width: 1680, height: 820 })
    await loadSample(page)
    await page.getByRole('checkbox', { name: 'Ribbon' }).check()
    const v = () => page.evaluate(() => (window as any).__excelViewer.getFreezeState())
    const freezeBtn = page.locator('.ribbon-panel .rb-btn[title*="冻结窗格"]')
    const menu = page.locator('.tb-menu')

    // 点一个正文数据格(非 A1)设活动格 → 动态标签出现非零行/列(首击后再点另一格,规避加载后首击落 A1)
    const box = (await page.locator('.render-area').boundingBox())!
    await page.mouse.click(box.x + 500, box.y + 300) // 预热(加载后首击落 A1)
    await page.waitForTimeout(400)
    await page.mouse.click(box.x + 500, box.y + 240) // 目标数据格
    await page.waitForTimeout(200)
    await freezeBtn.click()
    const labels = (await menu.locator('button').allInnerTexts()).map((s) => s.trim())
    // WPS 6 项齐全 + 动态标签随活动格(第N行 / 第X列,N/X 非零)
    expect(labels.some((l) => /冻结至第\d+行[A-Z]+列/.test(l)), '至活动格(行+列)动态标签').toBe(true)
    expect(labels.some((l) => /^冻结至第\d+行$/.test(l)), '只冻行动态标签').toBe(true)
    expect(labels.some((l) => /^冻结至第[A-Z]+列$/.test(l)), '只冻列动态标签').toBe(true)
    expect(labels).toContain('冻结表头')
    expect(labels).toContain('冻结首行')
    expect(labels).toContain('冻结首列')

    // 悬停「冻结首行」→ canvas 顶行带出现灰底(像素变化);不需活动格
    const bandSum = () => page.evaluate(() => {
      const c = document.querySelector('canvas.grid-canvas') as HTMLCanvasElement
      const d = c.getContext('2d')!.getImageData(180, 30, 140, 14).data // 首行带内一块区域
      let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i] + d[i + 1] + d[i + 2]
      return s
    })
    const base = await bandSum()
    await menu.getByRole('button', { name: '冻结首行' }).hover()
    await page.waitForTimeout(150)
    const hovered = await bandSum()
    expect(Math.abs(hovered - base), '悬停冻结项应高亮冻结区域(灰底,像素变化)').toBeGreaterThan(300)

    // 点「冻结首行」→ frozenRows=1(预览清除);再各模式
    await menu.getByRole('button', { name: '冻结首行' }).click()
    await expect.poll(async () => (await v()).frozenRows).toBe(1)

    // 冻结表头(样例 标题行+表头行)→ 冻前 2 行
    await freezeBtn.click()
    await menu.getByRole('button', { name: '冻结表头' }).click()
    await expect.poll(async () => (await v()).frozenRows).toBe(2)

    // 冻结首列 → {0,1};取消冻结
    await freezeBtn.click()
    await menu.getByRole('button', { name: '冻结首列' }).click()
    await expect.poll(async () => JSON.stringify(await v())).toBe(JSON.stringify({ frozenRows: 0, frozenCols: 1 }))
    await freezeBtn.click()
    await menu.getByRole('button', { name: '取消冻结' }).click()
    await expect.poll(async () => (await v()).frozenCols).toBe(0)
  })

  test('数据组:数据有效性 authoring(下拉列表)+ 删除重复项 + 文本分列', async ({ page }) => {
    await page.setViewportSize({ width: 1680, height: 860 })
    await loadSample(page)
    await page.getByRole('checkbox', { name: 'Ribbon' }).check()
    await page.getByRole('checkbox', { name: '编辑模式' }).check()
    await page.locator('.ribbon-tabs').getByRole('tab', { name: '数据' }).click()
    const panel = page.locator('.ribbon-panel')
    const dvRules = () => page.evaluate(() => (window as any).__excelViewer.getWorkbook()?.sheets?.[(window as any).__excelViewer.getActiveSheet()]?.dataValidationRules?.length ?? 0)

    // 下拉列表 → 数据有效性对话框(list)→ 填项 → 确定 → 规则入模型
    await page.evaluate(() => (window as any).__excelViewer.setSelection({ top: 8, left: 0, bottom: 8, right: 0 }))
    await page.waitForTimeout(150)
    await panel.locator('.rb-btn').filter({ hasText: '下拉列表' }).click()
    const dvCard = page.locator('.ooxml-datavalid-card')
    await expect(dvCard).toBeVisible()
    await dvCard.locator('[data-list]').fill('苹果,香蕉,橙子')
    await dvCard.locator('[data-ok]').click()
    await expect(dvCard).toBeHidden()
    await expect.poll(dvRules).toBeGreaterThanOrEqual(1)

    // 文本分列:活动格设 "x,y,z" → 选中 → 分列(逗号)→ 右侧格拆出
    await page.evaluate(() => { const v = (window as any).__excelViewer; v.editCell(9, 0, 'x,y,z'); v.setSelection({ top: 9, left: 0, bottom: 9, right: 0 }) })
    await page.waitForTimeout(100)
    await panel.locator('.rb-btn').filter({ hasText: '分列' }).click()
    const t2c = page.locator('.ooxml-t2c-card')
    await expect(t2c).toBeVisible()
    await t2c.locator('[data-delim="CUSTOM"]').check().catch(() => {})
    await t2c.locator('[name="dv-delim"][data-delim=","]').check()
    await t2c.locator('[data-ok]').click()
    await expect(t2c).toBeHidden()
    await expect.poll(() => page.evaluate(() => (window as any).__excelViewer.getCellValue(9, 1))).toBe('y')
    expect(await page.evaluate(() => (window as any).__excelViewer.getCellValue(9, 2))).toBe('z')

    // 删除重复项:造 3 行,两行重复 → 删 1 行
    await page.evaluate(() => {
      const v = (window as any).__excelViewer
      v.editCell(12, 0, 'dup'); v.editCell(12, 1, '1')
      v.editCell(13, 0, 'dup'); v.editCell(13, 1, '1')
      v.editCell(14, 0, 'uniq'); v.editCell(14, 1, '2')
      v.setSelection({ top: 12, left: 0, bottom: 14, right: 1 })
    })
    await page.waitForTimeout(100)
    await panel.locator('.rb-btn').filter({ hasText: '重复项' }).click()
    const rd = page.locator('.ooxml-removedup-card')
    await expect(rd).toBeVisible()
    await rd.locator('[data-header]').uncheck() // 无标题:三行都算数据
    await rd.locator('[data-ok]').click()
    await expect(rd).toBeHidden()
    // 重复行被删 → 原 row13 上移,row12='dup', row13='uniq'
    await expect.poll(() => page.evaluate(() => (window as any).__excelViewer.getCellValue(13, 0))).toBe('uniq')
  })

  test('审阅组:新建批注 + 显示批注 toggle + 保护工作表(锁定格变只读)', async ({ page }) => {
    await page.setViewportSize({ width: 1680, height: 860 })
    await loadSample(page)
    await page.getByRole('checkbox', { name: 'Ribbon' }).check()
    await page.getByRole('checkbox', { name: '编辑模式' }).check()
    await page.locator('.ribbon-tabs').getByRole('tab', { name: '审阅' }).click()
    const panel = page.locator('.ribbon-panel')

    // 新建批注:选 (5,1) → 新建批注 → 输入 → 确定 → 该格有批注
    await page.evaluate(() => (window as any).__excelViewer.setSelection({ top: 5, left: 1, bottom: 5, right: 1 }))
    await page.waitForTimeout(120)
    await panel.locator('.rb-btn').filter({ hasText: '新建批注' }).click()
    const cmt = page.locator('.ooxml-comment-card')
    await expect(cmt).toBeVisible()
    await cmt.locator('[data-text]').fill('请复核')
    await cmt.locator('[data-ok]').click()
    await expect(cmt).toBeHidden()
    await expect.poll(() => page.evaluate(() => (window as any).__excelViewer.getCellComment(5, 1))).toContain('请复核')

    // 显示批注:小图标按钮(用 title 定位)→ toggle active
    await panel.locator('.rb-btn[title*="显示"]').first().click()
    await expect.poll(() => page.evaluate(() => (window as any).__excelViewer.isShowAllComments())).toBe(true)

    // 保护工作表:确定(无密码)→ 已保护 → 默认锁定格变只读
    await panel.locator('.rb-btn').filter({ hasText: '保护工作表' }).click()
    const ps = page.locator('.ooxml-protectsheet-card')
    await expect(ps).toBeVisible()
    await ps.locator('[data-ok]').click()
    await expect(ps).toBeHidden()
    await expect.poll(() => page.evaluate(() => (window as any).__excelViewer.isSheetProtected())).toBe(true)
    expect(await page.evaluate(() => (window as any).__excelViewer.isCellEditable(3, 3))).toBe(false)

    // 撤销保护(再点 → unprotect 无密码直接确定)→ 恢复可编辑
    await panel.locator('.rb-btn').filter({ hasText: '保护工作表' }).click()
    const un = page.locator('.ooxml-protectsheet-card')
    await expect(un).toBeVisible()
    await un.locator('[data-ok]').click()
    await expect(un).toBeHidden()
    await expect.poll(() => page.evaluate(() => (window as any).__excelViewer.isSheetProtected())).toBe(false)
  })

  test('审阅组:锁定单元格 toggle + 保护工作簿', async ({ page }) => {
    await page.setViewportSize({ width: 1680, height: 860 })
    await loadSample(page)
    await page.getByRole('checkbox', { name: 'Ribbon' }).check()
    await page.getByRole('checkbox', { name: '编辑模式' }).check()
    await page.locator('.ribbon-tabs').getByRole('tab', { name: '审阅' }).click()
    const panel = page.locator('.ribbon-panel')

    // 锁定单元格:默认锁定 → 点一次解锁
    await page.evaluate(() => (window as any).__excelViewer.setSelection({ top: 2, left: 2, bottom: 2, right: 2 }))
    await page.waitForTimeout(120)
    expect(await page.evaluate(() => (window as any).__excelViewer.isSelectionLocked())).toBe(true)
    await panel.locator('.rb-btn').filter({ hasText: '锁定单元格' }).click()
    await expect.poll(() => page.evaluate(() => (window as any).__excelViewer.isSelectionLocked())).toBe(false)

    // 保护工作簿:勾结构 → 确定 → 已保护(该对话框无 class,用 data-struct 定位)
    await panel.locator('.rb-btn').filter({ hasText: '保护工作簿' }).click()
    await expect(page.locator('[data-struct]')).toBeVisible()
    await page.locator('[data-ok]').click()
    await expect.poll(() => page.evaluate(() => (window as any).__excelViewer.isWorkbookProtected())).toBe(true)
  })

  test('视图组:编辑栏 / 行号列标 / 网格线 / 任务窗格 四开关', async ({ page }) => {
    await page.setViewportSize({ width: 1680, height: 860 })
    await loadSample(page)
    await page.getByRole('checkbox', { name: 'Ribbon' }).check()
    await page.locator('.ribbon-tabs').getByRole('tab', { name: '视图' }).click()
    const panel = page.locator('.ribbon-panel')

    // 编辑栏:默认显示 → 关 → 公式栏 DOM 消失
    await expect(page.locator('.formula-bar')).toBeVisible()
    await panel.locator('.rb-btn[title*="编辑栏"]').first().click()
    await expect(page.locator('.formula-bar')).toBeHidden()
    await expect.poll(() => page.evaluate(() => (window as any).__excelViewer.isFormulaBarVisible())).toBe(false)

    // 行号列标:切换 → api 反映
    await panel.locator('.rb-btn[title*="行号列标"]').first().click()
    await expect.poll(() => page.evaluate(() => (window as any).__excelViewer.areHeadersVisible())).toBe(false)

    // 网格线:切换 → sheet.showGridLines 反映
    await panel.locator('.rb-btn[title*="网格线"]').first().click()
    await expect.poll(() => page.evaluate(() => (window as any).__excelViewer.isGridLinesVisible())).toBe(false)

    // 任务窗格:打开 → 右停靠面板可见;关闭 → 消失
    await panel.locator('.rb-btn[title*="任务窗格"]').first().click()
    await expect(page.locator('.ooxml-taskpane')).toBeVisible()
    await expect(page.locator('.ooxml-taskpane')).toContainText('任务窗格')
    await page.locator('.ooxml-taskpane [data-close]').click()
    await expect(page.locator('.ooxml-taskpane')).toHaveCount(0)
  })

  test('公式组:插入函数对话框(选函数→逐参→实时预览→插入)+ 计算选项手动/重算', async ({ page }) => {
    await page.setViewportSize({ width: 1680, height: 860 })
    await loadSample(page)
    await page.getByRole('checkbox', { name: 'Ribbon' }).check()
    await page.getByRole('checkbox', { name: '编辑模式' }).check()
    await page.locator('.ribbon-tabs').getByRole('tab', { name: '公式' }).click()
    const panel = page.locator('.ribbon-panel')

    // 数学和三角 ▾ → SUM → 对话框
    await panel.locator('.rb-btn').filter({ hasText: '数学和三角' }).click()
    await page.locator('.tb-menu button').filter({ hasText: /^SUM/ }).first().click()
    const card = page.locator('.ooxml-insertfn-card')
    await expect(card).toBeVisible()
    // 逐参填 B3:B7 → 实时预览 8385(单价合计)+ 公式
    await card.locator('[data-arg="0"]').fill('B3:B7')
    await expect.poll(async () => (await card.locator('[data-preview]').textContent())?.trim()).toBe('8385')
    await expect(card.locator('[data-formula]')).toHaveText('=SUM(B3:B7)')
    // 确定 → 活动格插入 =SUM(不出现 ==)
    await card.locator('[data-ok]').click()
    await expect(card).toBeHidden()
    const edit = await page.evaluate(() => (window as any).__excelViewer.getCellEditString())
    expect(edit).toMatch(/^=SUM\(/)
    expect(edit.startsWith('==')).toBe(false)

    // 插入函数(fx)→ 选函数态(picker)可搜索
    await panel.locator('.rb-btn[title^="插入函数"]').click()
    await expect(card).toBeVisible()
    await card.locator('[data-search]').fill('vlook')
    await expect(card.locator('[data-fn="VLOOKUP"]')).toBeVisible()
    await page.keyboard.press('Escape')

    // 计算选项 → 手动:编辑源格 → 依赖公式不变;重算工作簿 → 变
    // 内置公式引擎异步 warm;等就绪再断言(而非 ready 才跑、否则静默跳过,避免"没测到也绿")
    await expect.poll(() => page.evaluate(() => (window as any).__excelViewer.isRecalcReady?.() ?? false), { timeout: 8000 }).toBe(true)
    await panel.getByRole('button', { name: /计算选项/ }).click()
    await page.locator('.tb-menu').getByRole('button', { name: /手动/ }).click()
    const d3Before = await page.evaluate(() => (window as any).__excelViewer.getCellValue(2, 3)) // 金额 D3=B3*C3
    await page.evaluate(() => (window as any).__excelViewer.editCell(2, 1, 9999)) // 单价 B3=9999
    expect(await page.evaluate(() => (window as any).__excelViewer.getCellValue(2, 3)), '手动:D3 未级联').toBe(d3Before)
    await panel.getByRole('button', { name: /重算工作簿/ }).click()
    await expect.poll(async () => page.evaluate(() => (window as any).__excelViewer.getCellValue(2, 3))).toBe(9999 * 120)
  })

  test('页面组:打印预览 → 弹分页预览浮层(页图 + 页码 + 打印/关闭);只读也可用(批 B)', async ({ page }) => {
    await page.setViewportSize({ width: 1680, height: 820 })
    await loadSample(page) // 不勾编辑模式:打印预览只读可用
    await page.getByRole('checkbox', { name: 'Ribbon' }).check()
    await page.locator('.ribbon-tabs').getByRole('tab', { name: '页面' }).click()
    await page.locator('.ribbon-panel').getByRole('button', { name: /打印预览/ }).click()
    const pv = page.locator('.ooxml-print-preview')
    await expect(pv).toBeVisible()
    await expect(pv.locator('.ooxml-print-preview-stage canvas')).toBeVisible() // 分页页图
    await expect(pv.getByText(/第 1 \//)).toBeVisible() // 页码标
    await expect(pv.locator('[data-print]')).toBeVisible() // 打印按钮在
    await pv.locator('[data-close]').click()
    await expect(pv).toBeHidden()
  })

  test('页面组:背景水印对话框 → 设文字水印 → 应用 + 撤销', async ({ page }) => {
    await page.setViewportSize({ width: 1680, height: 820 })
    await loadSample(page)
    await page.getByRole('checkbox', { name: 'Ribbon' }).check()
    await page.getByRole('checkbox', { name: '编辑模式' }).check()
    await page.locator('.ribbon-tabs').getByRole('tab', { name: '页面' }).click()
    await page.locator('.ribbon-panel').getByRole('button', { name: /背景图片/ }).click()
    await expect(page.locator('.ooxml-background-card')).toBeVisible()
    await page.locator('.ooxml-background-card input[data-wm-text]').fill('机密')
    await page.locator('.ooxml-background-card').getByRole('button', { name: '确定' }).click()
    await expect
      .poll(() => page.evaluate(() => (window as any).__excelViewer.getWatermark()?.text))
      .toBe('机密')
    await page.evaluate(() => (window as any).__excelViewer.undo())
    await expect
      .poll(() => page.evaluate(() => !!(window as any).__excelViewer.getWatermark()))
      .toBe(false)
  })

  test('设置面板:常规 tab → 切换编辑模式 → 组件可编辑 + 同步 demo 顶栏勾选', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 820 })
    await loadSample(page)
    await page.getByRole('checkbox', { name: 'Ribbon' }).check() // 齿轮仅 Ribbon 模式出现
    await expect(page.getByRole('checkbox', { name: '编辑模式' })).not.toBeChecked() // 初始只读
    await page.locator('.ribbon-gear').click()
    await expect(page.locator('.ooxml-settings-card')).toBeVisible()
    await page.locator('.ooxml-settings-card').getByRole('button', { name: '常规' }).click()
    await page.locator('.ooxml-settings-card [data-editable]').check() // 面板里开编辑模式
    await page.locator('.ooxml-settings-card').getByRole('button', { name: '完成' }).click()
    // demo 顶栏「编辑模式」勾选被 @update:editable 同步
    await expect(page.getByRole('checkbox', { name: '编辑模式' })).toBeChecked()
    // 组件确实进入可编辑:editCell 生效
    await page.evaluate(() => (window as any).__excelViewer.editCell(3, 0, 'SET_EDIT'))
    await expect
      .poll(() => page.evaluate(() => (window as any).__excelViewer.getCellText(3, 0)))
      .toBe('SET_EDIT')
  })

  test('设置面板:粘贴 tab → 粘贴行为配置(原「⚙ 粘贴配置」并入)→ 改即生效', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 820 })
    await loadSample(page)
    await page.getByRole('checkbox', { name: 'Ribbon' }).check()
    await page.locator('.ribbon-gear').click()
    await expect(page.locator('.ooxml-settings-card')).toBeVisible()
    await page.locator('.ooxml-settings-card').getByRole('button', { name: '粘贴', exact: true }).click()
    // 7 项下拉
    await expect(page.locator('.ooxml-settings-card select[data-pkey]')).toHaveCount(7)
    // 点「仅值」预设 → cellStyle 变 skip + setPasteBehavior 生效
    await page.locator('.ooxml-settings-card').getByRole('button', { name: '仅值(保留目标)' }).click()
    await expect(page.locator('.ooxml-settings-card select[data-pkey="cellStyle"]')).toHaveValue('skip')
    await expect
      .poll(() => page.evaluate(() => (window as any).__excelViewer.getPasteBehavior().cellStyle))
      .toBe('skip')
  })

  test('修改标记 *:编辑出现 * → 彻底撤回后消失(WPS 式)', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 820 })
    await loadSample(page)
    await page.getByRole('checkbox', { name: '编辑模式' }).check()
    const star = page.locator('.toolbar .file .modified')
    await expect(star).toHaveCount(0) // 初始未改动
    // 等编辑模式生效(demo editable 经 watch 异步下发)再改
    await expect.poll(() => page.evaluate(() => (window as any).__excelViewer.isCellEditable(3, 3))).toBe(true)
    await page.evaluate(() => (window as any).__excelViewer.editCell(3, 3, '改一下'))
    await expect.poll(() => page.evaluate(() => (window as any).__excelViewer.isDirty())).toBe(true)
    await expect(star).toBeVisible() // 编辑后出现 *
    await page.evaluate(() => (window as any).__excelViewer.undo())
    await expect(star).toHaveCount(0) // 彻底撤回 → * 消失
    await expect.poll(() => page.evaluate(() => (window as any).__excelViewer.isDirty())).toBe(false)
  })

  test('导出下拉:新增 导出为 xlsx / csv / json 项', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 820 })
    await loadSample(page)
    await page.locator('.export-wrap .export-btn').click()
    const menu = page.locator('.export-wrap .menu')
    await expect(menu).toBeVisible()
    await expect(menu.getByRole('button', { name: '导出为 Excel (.xlsx)' })).toBeVisible()
    await expect(menu.getByRole('button', { name: '导出为 CSV (.csv)' })).toBeVisible()
    await expect(menu.getByRole('button', { name: '导出为 JSON (.json)' })).toBeVisible()
    // 原有项仍在
    await expect(menu.getByRole('button', { name: '导出为图片 (PNG)' })).toBeVisible()
  })

  test('设置面板:快捷键 tab → 列出快捷键分组 + kbd', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 820 })
    await loadSample(page)
    await page.getByRole('checkbox', { name: 'Ribbon' }).check()
    await page.locator('.ribbon-gear').click()
    await expect(page.locator('.ooxml-settings-card')).toBeVisible()
    await page.locator('.ooxml-settings-card').getByRole('button', { name: '快捷键' }).click()
    const card = page.locator('.ooxml-settings-card')
    await expect(card).toContainText('导航')
    await expect(card).toContainText('撤销')
    await expect(card.locator('kbd').filter({ hasText: 'F2' })).toBeVisible()
    await expect(card.locator('kbd').first()).toBeVisible()
  })

  test('设置面板:新建板块 → 出现在 Ribbon → 刷新后持久化', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 820 })
    await loadSample(page)
    await page.getByRole('checkbox', { name: 'Ribbon' }).check()
    await page.locator('.ribbon-gear').click()
    await expect(page.locator('.ooxml-settings-card')).toBeVisible()
    await page.locator('.ooxml-settings-card').getByRole('button', { name: '＋ 新建板块' }).click()
    await page.locator('.ooxml-settings-card').getByRole('button', { name: '完成' }).click()
    await expect(page.locator('.ribbon-tabs').getByRole('tab', { name: '新板块' })).toBeVisible()

    // 刷新 → 重新加载示例 → 重新开 Ribbon → 持久化的「新板块」仍在(localStorage 存活)
    await page.reload()
    await loadSample(page)
    await page.getByRole('checkbox', { name: 'Ribbon' }).check()
    await expect(page.locator('.ribbon-tabs').getByRole('tab', { name: '新板块' })).toBeVisible()

    // 重置 → 刷新后「新板块」消失
    await page.locator('.ribbon-gear').click()
    await page.locator('.ooxml-settings-card').getByRole('button', { name: '重置板块布局' }).click()
    await page.reload()
    await loadSample(page)
    await page.getByRole('checkbox', { name: 'Ribbon' }).check()
    await expect(page.locator('.ribbon-tabs').getByRole('tab', { name: '新板块' })).toHaveCount(0)
  })

  test('demo 默认即 Ribbon(加载后不取消勾选 → tab 条 + 分组面板)', async ({ page }) => {
    await page.setViewportSize({ width: 1680, height: 820 })
    await page.goto('/')
    await page.getByRole('button', { name: '加载示例' }).click()
    await expect(page.locator('canvas.grid-canvas')).toBeVisible({ timeout: 20_000 })
    await expect(page.getByRole('checkbox', { name: 'Ribbon' })).toBeChecked() // demo 默认勾选 = 库默认开 Ribbon
    await expect(page.locator('.ribbon-tabs')).toBeVisible()
    await expect(page.locator('.ribbon-panel')).toBeVisible()
  })

  test('取消勾选 Ribbon → 旧扁平工具栏(无 tab 条 / 无分组面板)', async ({ page }) => {
    await page.setViewportSize({ width: 1680, height: 800 })
    await loadSample(page) // loadSample 已取消 Ribbon 勾选
    await expect(page.locator('.ribbon-tabs')).toHaveCount(0)
    await expect(page.locator('.ribbon-panel')).toHaveCount(0)
    // 扁平工具栏仍在,同时可见 查找 + 格式刷
    const bar = page.locator('.action-toolbar')
    await expect(bar).toBeVisible()
    await expect(bar.getByRole('button', { name: /查找/ })).toBeVisible()
    await expect(bar.getByRole('button', { name: /格式刷/ })).toBeVisible()
  })
})
