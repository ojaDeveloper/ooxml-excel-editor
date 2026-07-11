import { describe, it, expect } from 'vitest'
import { buildStyleTool, STYLE_TOOL_IDS } from '../toolbar-builtins'
import { TOOL_CATALOG_BY_ID } from '../ribbon-types'

describe('buildStyleTool — 样式类内置工具', () => {
  const ctx = { controller: null, editable: true, hasSelection: true }

  it('每个 STYLE_TOOL_ID 都能构造(controller=null 也返项,不炸)', () => {
    for (const id of STYLE_TOOL_IDS) {
      const it = buildStyleTool(id, ctx)
      expect(it, `id=${id}`).not.toBeNull()
      expect(it!.id).toBe(id)
    }
  })

  it('未知 id → null(交回壳 builtinTool)', () => {
    expect(buildStyleTool('find', ctx)).toBeNull()
    expect(buildStyleTool('nope', ctx)).toBeNull()
  })

  it('editable=false 或无选区 → 主按钮 disabled', () => {
    expect(buildStyleTool('bold', { controller: null, editable: false, hasSelection: true })!.disabled).toBe(true)
    expect(buildStyleTool('bold', { controller: null, editable: true, hasSelection: false })!.disabled).toBe(true)
  })

  it('带下拉的工具有 items(font-name/font-size/borders/valign/merge/cells)', () => {
    for (const id of ['font-name', 'font-size', 'borders', 'valign', 'merge-cells', 'cells']) {
      const it = buildStyleTool(id, ctx)!
      expect(it.items && it.items.length, `id=${id}`).toBeTruthy()
    }
  })

  it('每个 STYLE_TOOL_ID 都在 TOOL_CATALOG 登记(无孤儿工具)', () => {
    for (const id of STYLE_TOOL_IDS) {
      expect(TOOL_CATALOG_BY_ID[id], `id=${id} 未在 TOOL_CATALOG`).toBeTruthy()
    }
  })

  it('controller.onClick 不抛(controller=null 时 no-op)', () => {
    expect(() => buildStyleTool('bold', ctx)!.onClick?.()).not.toThrow()
    expect(() => buildStyleTool('align-left', ctx)!.onClick?.()).not.toThrow()
  })

  // ===== Batch 4:画廊深化 =====
  it('单元格样式画廊:5 组(好差适中/数据模型/标题/主题/数字格式)含分组头 + 常用预设', () => {
    const items = buildStyleTool('cell-styles', ctx)!.items!
    const clickable = items.filter((i) => i.onClick)
    expect(clickable.length).toBeGreaterThanOrEqual(25) // 远多于旧 8 个
    const ids = items.map((i) => i.id)
    for (const key of ['cs-good', 'cs-bad', 'cs-neutral', 'cs-calc', 'cs-link', 'cs-accent1', 'cs-accent6', 'cs-cur', 'cs-comma0'])
      expect(ids, key).toContain(key)
    expect(items.some((i) => i.type === 'separator')).toBe(true) // 组间分隔
  })

  it('表格样式画廊:3 深浅 × 7 色(浅色/中等深浅/深色)', () => {
    const items = buildStyleTool('table-styles', ctx)!.items!
    const clickable = items.filter((i) => i.onClick)
    expect(clickable.length).toBe(21) // 3 tone × 7 color
    const ids = items.map((i) => i.id)
    for (const id of ['ts-blue-light', 'ts-green-medium', 'ts-purple-dark'])
      expect(ids, id).toContain(id)
    expect(clickable.every((i) => i.swatch)).toBe(true) // 每项带色块
  })

  it('选择性粘贴:paste 是分栏按钮(onClick + 4 预设菜单)', () => {
    const it = buildStyleTool('paste', ctx)!
    expect(it.onClick).toBeTruthy()
    const ids = (it.items ?? []).map((i) => i.id)
    for (const id of ['paste-all', 'paste-values', 'paste-vf', 'paste-cfg']) expect(ids, id).toContain(id)
  })

  it('下划线:分栏按钮 + 单/双/无下划线菜单', () => {
    const it = buildStyleTool('underline', ctx)!
    expect(it.onClick).toBeTruthy()
    const ids = (it.items ?? []).map((i) => i.id)
    for (const id of ['ul-single', 'ul-double', 'ul-none']) expect(ids, id).toContain(id)
  })

  // ===== 批 A:WPS 页面选项卡独立下拉 =====
  it('页面:页边距/方向/纸张/缩放 各是独立下拉(WPS 1:1),打印标题是按钮', () => {
    const margins = buildStyleTool('page-margins', ctx)!
    expect(margins.items!.map((i) => i.id)).toEqual(expect.arrayContaining(['mg-normal', 'mg-narrow', 'mg-wide', 'mg-custom']))
    const ori = buildStyleTool('page-orientation', ctx)!
    expect(ori.items!.map((i) => i.id)).toEqual(expect.arrayContaining(['ori-portrait', 'ori-landscape']))
    const paper = buildStyleTool('paper-size', ctx)!
    expect(paper.items!.map((i) => i.id)).toEqual(expect.arrayContaining(['ps-a4', 'ps-a3', 'ps-letter']))
    const scale = buildStyleTool('print-scale', ctx)!
    expect(scale.items!.map((i) => i.id)).toEqual(expect.arrayContaining(['sc-100', 'sc-fit', 'sc-custom']))
    const titles = buildStyleTool('print-titles', ctx)!
    expect(titles.onClick, '打印标题=按钮(开页面设置对话框)').toBeTruthy()
    expect(titles.items).toBeUndefined()
  })

  it('页面工具:editable=false → 主项 disabled(disE 门控)', () => {
    for (const id of ['page-margins', 'page-orientation', 'paper-size', 'print-scale', 'print-titles']) {
      expect(buildStyleTool(id, { controller: null, editable: false, hasSelection: false })!.disabled, id).toBe(true)
    }
  })

  it('图片:WPS 图片下拉(浮动式/嵌入单选 + 本地图片 + 批量插图 + 禁用手机)', () => {
    const it = buildStyleTool('image', ctx)!
    expect(it.onClick).toBeTruthy() // 点主按钮 = 本地图片
    const items = it.items ?? []
    const ids = items.map((i) => i.id)
    for (const id of ['img-mode-float', 'img-mode-cell', 'img-local', 'img-batch', 'img-phone']) expect(ids, id).toContain(id)
    expect(items.find((i) => i.id === 'img-phone')?.disabled).toBe(true) // 手机图片/拍照 禁用
  })
})
