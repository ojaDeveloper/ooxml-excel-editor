/**
 * 叠加层管理器(框架无关)。
 * 管理图片 / 图表(echarts)/ 形状文本框的 DOM 元素:按冻结四象限挂载、随滚动/缩放定位、销毁。
 * 纯 DOM + renderer 几何,零框架依赖 —— Vue / React 壳共用。
 */
import type * as EChartsNS from 'echarts'
import type { ChartSpec, EmbeddedAttachment, ImageAnchor, SheetModel } from '../model/types'
import type { CanvasRenderer, ViewState } from '../render/canvas-renderer'
import { anchorRect, type ContentRect } from '../overlay/anchor'
import { chartToOption } from '../overlay/chart-mapper'
import { loadECharts } from '../overlay/echarts-loader'

type Quad = 'main' | 'frow' | 'fcol' | 'corner'

/** 冻结四象限容器: 主区 / 冻结行 / 冻结列 / 冻结角 */
export interface OverlayQuads {
  main: HTMLElement
  frow: HTMLElement
  fcol: HTMLElement
  corner: HTMLElement
}

interface ChartInstance {
  el: HTMLDivElement
  inst: EChartsNS.ECharts
  spec: ChartSpec
  quad: Quad
  lastW: number
  lastH: number
}
interface ImageEl {
  /** 外层容器(overflow:hidden = ext 框;定位/旋转施于此,裁剪时裁掉溢出的 img) */
  el: HTMLElement
  /** 里层真正的 <img>(裁剪时放大 + 偏移,让可见区填满容器) */
  img: HTMLImageElement
  anchorIdx: number
  quad: Quad
}
interface ChartPlaceholder {
  el: HTMLDivElement
  spec: ChartSpec
  quad: Quad
}
interface ShapeEl {
  el: HTMLDivElement
  shapeIdx: number
  quad: Quad
}
interface PivotButtonEl {
  el: HTMLButtonElement
  tableIdx: number
  buttonIdx: number
  quad: Quad
}
interface AttachmentEl {
  attachment: EmbeddedAttachment
  el: HTMLButtonElement
  quad: Quad
  rect?: ContentRect
}

const CHART_BOX_CSS =
  'position:absolute;background:rgba(255,255,255,0.96);border:1px solid #e2e4e7;box-shadow:0 1px 4px rgba(0,0,0,0.08);'
const PLACEHOLDER_CSS =
  'display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;color:#6b7785;border-style:dashed;box-sizing:border-box;padding:8px;overflow:hidden;'

/** 浮动图选中态的 8 个控制点方向(nw 起顺时针);控制器命中/缩放共用此顺序。 */
export const IMAGE_HANDLE_DIRS = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as const
export type ImageHandleDir = (typeof IMAGE_HANDLE_DIRS)[number]

export class OverlayManager {
  private chartInstances: ChartInstance[] = []
  private imageEls: ImageEl[] = []
  private chartPlaceholders: ChartPlaceholder[] = []
  private shapeEls: ShapeEl[] = []
  private pivotButtonEls: PivotButtonEl[] = []
  private attachmentEls: AttachmentEl[] = []
  /** 防止异步加载 echarts 期间已切表/重建: build 自增,await 后 token 变了就放弃 */
  private buildToken = 0
  /** 当前选中的浮动图 index(-1 无);画选框 + 8 控制点 + 旋转柄(整组随图旋转)。 */
  private selectedImageIdx = -1
  private selWrap: HTMLElement | null = null // 旋转容器 = 选框(rotate 施于此,box+控制点整体转)
  private selHandles: { el: HTMLElement; dir: ImageHandleDir }[] = []
  private selRotateHandle: HTMLElement | null = null

  constructor(private quads: OverlayQuads, private openAttachment?: (attachment: EmbeddedAttachment) => void) {}

  /** 设选中浮动图(-1 清);实际画/隐藏在下一次 position() 里做。 */
  setSelectedImage(idx: number): void { this.selectedImageIdx = idx }

  private container(q: Quad): HTMLElement {
    return this.quads[q]
  }

  /** 锚点落在哪个象限(冻结行/列内的钉住,其余随滚动) */
  private quadrantOf(anchor: Pick<ImageAnchor, 'from' | 'to' | 'extWidthEmu' | 'extHeightEmu'>, renderer: CanvasRenderer): Quad {
    const fz = renderer.freezeGeometry
    if (!fz.frozenRows && !fz.frozenCols) return 'main' // 无冻结:全落 main
    // 按图片**左上角实际落点**判定所在象限,而非 from.row/col ——
    // 拖拽后 setImageRect 把锚点收敛成 A1+大偏移(from 恒为 row0/col0),
    // 用 from.row/col 会把拖到正文区的浮动图误判进极小的冻结角象限、被 overflow 裁死。
    const rect = anchorRect(renderer.metrics, anchor)
    // 只有**整幅图**都落在冻结带内才钉到冻结象限;跨越冻结分割线的浮动图归 main。
    // 否则冻结象限极小的 overflow:hidden 会把跨界图裁成左上角一小块(拖进冻结区只剩左上角的根因)。
    // 归 main 后由 main 象限在分割线处自然裁剪(等同 Excel/WPS 滚动到冻结线的行为),图整体可见。
    const top = fz.frozenRows > 0 && rect.top + rect.height <= fz.frozenHeight + 0.5
    const left = fz.frozenCols > 0 && rect.left + rect.width <= fz.frozenWidth + 0.5
    if (top && left) return 'corner'
    if (top) return 'frow'
    if (left) return 'fcol'
    return 'main'
  }

  dispose(): void {
    for (const a of this.attachmentEls) a.el.remove()
    this.attachmentEls = []
    for (const c of this.chartInstances) {
      c.inst.dispose()
      c.el.remove()
    }
    this.chartInstances = []
    for (const p of this.chartPlaceholders) p.el.remove()
    this.chartPlaceholders = []
    for (const sh of this.shapeEls) sh.el.remove()
    this.shapeEls = []
    for (const p of this.pivotButtonEls) p.el.remove()
    this.pivotButtonEls = []
    for (const im of this.imageEls) im.el.remove()
    this.imageEls = []
    this.selWrap?.remove(); this.selWrap = null // 含 8 控制点 + 旋转柄(子元素随之移除)
    this.selHandles = []
    this.selRotateHandle = null
  }

  /** 重建该表全部叠加层(先销毁再挂载),末尾定位一次 */
  async build(sheet: SheetModel, renderer: CanvasRenderer, view: ViewState): Promise<void> {
    this.dispose()
    const token = ++this.buildToken

    for (let i = 0; i < sheet.images.length; i++) {
      const anchor = sheet.images[i]
      const quad = this.quadrantOf(anchor, renderer)
      const wrap = document.createElement('div')
      wrap.className = 'ov-img-wrap'
      wrap.style.cssText = 'position:absolute;overflow:hidden;transform-origin:center;pointer-events:none' // 穿透:命中/拖拽走控制器几何(DPR 安全)
      const img = document.createElement('img')
      img.src = anchor.src
      img.draggable = false
      img.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;object-fit:fill;pointer-events:none'
      wrap.appendChild(img)
      this.container(quad).appendChild(wrap)
      this.imageEls.push({ el: wrap, img, anchorIdx: i, quad })
    }

    // 形状 / 文本框
    for (let i = 0; i < sheet.shapes.length; i++) {
      const shape = sheet.shapes[i]
      const quad = this.quadrantOf(shape.anchor, renderer)
      const el = document.createElement('div')
      el.style.position = 'absolute'
      el.style.boxSizing = 'border-box'
      el.style.pointerEvents = 'none'
      el.style.overflow = 'hidden'
      el.style.display = 'flex'
      el.style.padding = '3px 5px'
      el.style.alignItems = 'center'
      el.style.justifyContent = shape.align === 'center' ? 'center' : shape.align === 'right' ? 'flex-end' : 'flex-start'
      el.style.whiteSpace = 'pre-wrap'
      el.style.wordBreak = 'break-word'
      el.style.lineHeight = '1.2'
      if (shape.fillColor) el.style.background = shape.fillColor
      if (shape.lineColor) el.style.border = `1px solid ${shape.lineColor}`
      if (shape.geom === 'roundRect') el.style.borderRadius = '8px'
      else if (shape.geom === 'ellipse') el.style.borderRadius = '50%'
      if (shape.textColor) el.style.color = shape.textColor
      if (shape.bold) el.style.fontWeight = 'bold'
      el.style.textAlign = shape.align ?? 'left'
      el.textContent = shape.text ?? ''
      this.container(quad).appendChild(el)
      this.shapeEls.push({ el, shapeIdx: i, quad })
    }

    if (sheet.charts.length) {
      let echarts: typeof EChartsNS | null = null
      try {
        echarts = await loadECharts()
      } catch (e) {
        // echarts 是可选 peer 依赖,宿主未安装时降级
        console.warn('[ooxml-preview] 未能加载 echarts,图表降级为占位提示。请安装依赖: npm i echarts', e)
      }
      // 异步加载期间可能已切表/重建 → token 变了就放弃
      if (token !== this.buildToken) return

      for (const chart of sheet.charts) {
        const quad = this.quadrantOf(chart.anchor, renderer)
        if (echarts) {
          const el = document.createElement('div')
          el.style.cssText = CHART_BOX_CSS
          this.container(quad).appendChild(el)
          const inst = echarts.init(el)
          try {
            inst.setOption(chartToOption(chart))
          } catch (e) {
            console.warn('[ooxml-preview] 图表渲染失败:', e)
          }
          this.chartInstances.push({ el, inst, spec: chart, quad, lastW: 0, lastH: 0 })
        } else {
          const el = document.createElement('div')
          el.style.cssText = CHART_BOX_CSS + PLACEHOLDER_CSS
          el.innerHTML =
            '<div style="font-size:22px;line-height:1">📊</div>' +
            '<div style="margin-top:6px;font-weight:600">图表</div>' +
            '<div style="margin-top:2px;font-size:11px;color:#9aa4ae">渲染需安装 echarts 依赖</div>'
          this.container(quad).appendChild(el)
          this.chartPlaceholders.push({ el, spec: chart, quad })
        }
      }
    }

    for (let ti = 0; ti < sheet.pivotTables.length; ti++) {
      const table = sheet.pivotTables[ti]
      for (let bi = 0; bi < table.buttons.length; bi++) {
        const btn = table.buttons[bi]
        const anchor: ImageAnchor = {
          src: '',
          from: { row: btn.row, col: btn.col, rowOffEmu: 0, colOffEmu: 0 },
          to: { row: btn.row + 1, col: btn.col + 1, rowOffEmu: 0, colOffEmu: 0 },
        }
        const quad = this.quadrantOf(anchor, renderer)
        const el = document.createElement('button')
        el.type = 'button'
        el.className = `ooxml-pivot-button ${btn.kind}`
        el.title = `${table.name}: ${btn.label}`
        el.setAttribute('aria-label', `透视表字段 ${btn.label}`)
        const label = document.createElement('span')
        label.className = 'ooxml-pivot-label'
        label.textContent = btn.label
        const caret = document.createElement('span')
        caret.className = 'ooxml-pivot-caret'
        caret.textContent = '▾'
        el.append(label, caret)
        this.container(quad).appendChild(el)
        this.pivotButtonEls.push({ el, tableIdx: ti, buttonIdx: bi, quad })
      }
    }
    for (const attachment of sheet.attachments ?? []) {
      const el = document.createElement('button')
      el.type = 'button'
      el.className = 'ooxml-attachment'
      el.title = attachment.fileName
      el.setAttribute('aria-label', attachment.fileName)
      // Pointer hits go through the scroller; the button provides keyboard access.
      el.style.cssText = 'position:absolute;pointer-events:none;box-sizing:border-box;display:flex;align-items:center;text-align:left;gap:6px;padding:0 6px;border:1px solid #d3d8dc;border-radius:4px;background:#fff;color:#20252a;font:12px/1.2 system-ui,sans-serif;overflow:hidden;'
      const kind = document.createElement('span')
      kind.setAttribute('aria-hidden', 'true')
      kind.style.cssText = 'flex:none;padding:2px 3px;border-radius:3px;background:#e6f3ed;color:#137548;font-weight:600;'
      kind.textContent = attachment.mime === 'application/pdf' ? 'PDF' : '附件'
      const name = document.createElement('span')
      name.style.cssText = 'min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;'
      name.textContent = attachment.fileName
      el.append(kind, name)
      el.addEventListener('click', () => this.openAttachment?.(attachment))
      const quad = this.quadrantOf(attachment.anchor, renderer)
      this.container(quad).appendChild(el)
      this.attachmentEls.push({ attachment, el, quad })
    }
    this.position(sheet, renderer, view)
  }

  attachmentAt(x: number, y: number): EmbeddedAttachment | undefined {
    for (let i = this.attachmentEls.length - 1; i >= 0; i--) {
      const rect = this.attachmentEls[i].rect
      if (rect && x >= rect.left && y >= rect.top && x < rect.left + rect.width && y < rect.top + rect.height) {
        return this.attachmentEls[i].attachment
      }
    }
  }

  /** 按当前视图(滚动/缩放)重新定位四象限容器与各叠加层 */
  position(sheet: SheetModel, renderer: CanvasRenderer, view: ViewState): void {
    const hw = renderer.metrics.rowHeaderWidth
    const hh = renderer.metrics.colHeaderHeight
    const fz = renderer.freezeGeometry
    const fw = fz.frozenWidth
    const fh = fz.frozenHeight
    const bodyW = Math.max(0, view.width - hw - fw)
    const bodyH = Math.max(0, view.height - hh - fh)

    setQuad(this.quads.corner, hw, hh, fw, fh)
    setQuad(this.quads.frow, hw + fw, hh, bodyW, fh)
    setQuad(this.quads.fcol, hw, hh + fh, fw, bodyH)
    setQuad(this.quads.main, hw + fw, hh + fh, bodyW, bodyH)

    for (const a of this.attachmentEls) {
      const { from } = a.attachment.anchor
      const hidden = sheet.rows.get(from.row)?.hidden || sheet.columns.get(from.col)?.hidden
      const rect = anchorRect(renderer.metrics, a.attachment.anchor)
      rect.height = Math.min(rect.height, 44 * renderer.metrics.zoom)
      const quad = this.quadrantOf(a.attachment.anchor, renderer)
      if (quad !== a.quad) { a.quad = quad; this.container(quad).appendChild(a.el) }
      placeInQuad(a.el, rect, quad, fw, fh, view)
      const scrollsX = quad === 'main' || quad === 'frow'
      const scrollsY = quad === 'main' || quad === 'fcol'
      const left = rect.left + hw - (scrollsX ? view.scrollX : 0)
      const top = rect.top + hh - (scrollsY ? view.scrollY : 0)
      const x = Math.max(left, hw + (scrollsX ? fw : 0))
      const y = Math.max(top, hh + (scrollsY ? fh : 0))
      const width = Math.min(left + rect.width, scrollsX ? view.width : hw + fw) - x
      const height = Math.min(top + rect.height, scrollsY ? view.height : hh + fh) - y
      a.rect = !hidden && width > 0 && height > 0 ? { left: x, top: y, width, height } : undefined
      a.el.hidden = !a.rect
      a.el.style.display = a.rect ? 'flex' : 'none'
    }

    for (const im of this.imageEls) {
      const anchor = sheet.images[im.anchorIdx]
      if (!anchor) continue // 图片在 build 与 position 之间被移除(如转内嵌图)→ 跳过,待重建
      // 拖拽只走 position()(不 rebuild),故此处按当前落点**重判象限**:图从冻结区拖进正文(或反之)时
      // 把 <img> 迁到新象限容器,否则会被原象限的 overflow:hidden 裁死、"拖不出去"。
      const q = this.quadrantOf(anchor, renderer)
      if (q !== im.quad) { this.container(q).appendChild(im.el); im.quad = q }
      placeInQuad(im.el, anchorRect(renderer.metrics, anchor), q, fw, fh, view)
      im.el.style.transform = anchor.rotation ? `rotate(${anchor.rotation}deg)` : '' // 旋转(围绕中心)
      // 裁剪:里层 <img> 放大到 1/(1-l-r) 宽、1/(1-t-b) 高并左上偏移,让可见区填满容器(容器 overflow:hidden 裁掉)
      const cr = anchor.crop
      if (cr && (cr.l || cr.t || cr.r || cr.b)) {
        const vw = Math.max(0.01, 1 - cr.l - cr.r)
        const vh = Math.max(0.01, 1 - cr.t - cr.b)
        im.img.style.width = `${100 / vw}%`
        im.img.style.height = `${100 / vh}%`
        im.img.style.left = `${(-cr.l / vw) * 100}%`
        im.img.style.top = `${(-cr.t / vh) * 100}%`
      } else {
        im.img.style.width = '100%'
        im.img.style.height = '100%'
        im.img.style.left = '0'
        im.img.style.top = '0'
      }
    }
    this.positionSelection(sheet, renderer, fw, fh, view)
    const shapeFont = Math.round(11 * (96 / 72) * renderer.metrics.zoom)
    for (const sh of this.shapeEls) {
      sh.el.style.fontSize = shapeFont + 'px'
      placeInQuad(sh.el, anchorRect(renderer.metrics, sheet.shapes[sh.shapeIdx].anchor), sh.quad, fw, fh, view)
    }
    for (const c of this.chartInstances) {
      const rect = anchorRect(renderer.metrics, c.spec.anchor)
      placeInQuad(c.el, rect, c.quad, fw, fh, view)
      // 只有尺寸真变(缩放)才 resize;滚动只改位置,不必 resize(很费)
      if (c.lastW !== rect.width || c.lastH !== rect.height) {
        c.inst.resize()
        c.lastW = rect.width
        c.lastH = rect.height
      }
    }
    for (const p of this.chartPlaceholders) {
      placeInQuad(p.el, anchorRect(renderer.metrics, p.spec.anchor), p.quad, fw, fh, view)
    }
    for (const p of this.pivotButtonEls) {
      const btn = sheet.pivotTables[p.tableIdx]?.buttons[p.buttonIdx]
      if (!btn) continue
      const rect = cellRect(renderer, btn.row, btn.col)
      placeInQuad(p.el, rect, p.quad, fw, fh, view)
    }
  }

  /** 选中浮动图的选框 + 8 控制点 + 旋转柄定位(整组放旋转容器里,随图旋转;坐标全 CSS 像素,DPR 无关)。 */
  private positionSelection(sheet: SheetModel, renderer: CanvasRenderer, fw: number, fh: number, view: ViewState): void {
    const anchor = this.selectedImageIdx >= 0 ? sheet.images[this.selectedImageIdx] : null
    if (!anchor) { this.hideSelection(); return }
    this.ensureSelEls()
    const quad = this.quadrantOf(anchor, renderer)
    const container = this.container(quad)
    const rect = anchorRect(renderer.metrics, anchor)
    const x = quad === 'main' || quad === 'frow' ? rect.left - fw - view.scrollX : rect.left
    const y = quad === 'main' || quad === 'fcol' ? rect.top - fh - view.scrollY : rect.top
    const w = rect.width
    const h = rect.height
    const wrap = this.selWrap!
    if (wrap.parentElement !== container) container.appendChild(wrap)
    wrap.style.left = `${x}px`
    wrap.style.top = `${y}px`
    wrap.style.width = `${w}px`
    wrap.style.height = `${h}px`
    wrap.style.transform = anchor.rotation ? `rotate(${anchor.rotation}deg)` : ''
    wrap.style.display = ''
    // 8 控制点在 wrap 本地坐标(control 点居中在边/角 → -5);随 wrap 旋转
    const pts: Record<ImageHandleDir, [number, number]> = {
      nw: [0, 0], n: [w / 2, 0], ne: [w, 0], e: [w, h / 2],
      se: [w, h], s: [w / 2, h], sw: [0, h], w: [0, h / 2],
    }
    for (const { el, dir } of this.selHandles) {
      const [hx, hy] = pts[dir]
      el.style.left = `${hx - 5}px`
      el.style.top = `${hy - 5}px`
    }
    // 旋转柄:顶边中点上方 26px
    this.selRotateHandle!.style.left = `${w / 2 - 6}px`
    this.selRotateHandle!.style.top = '-26px'
  }
  private ensureSelEls(): void {
    if (this.selWrap) return
    const wrap = document.createElement('div')
    wrap.className = 'ov-img-selbox'
    wrap.style.cssText = 'position:absolute;box-sizing:border-box;border:1.5px solid #217346;pointer-events:none;transform-origin:center;z-index:2;'
    this.selWrap = wrap
    for (const dir of IMAGE_HANDLE_DIRS) {
      const el = document.createElement('div')
      el.className = 'ov-img-handle ov-img-handle-' + dir
      // pointer-events:none —— 命中由控制器按几何算(走 localXY+metrics,DPR 安全),不靠 DOM 事件
      el.style.cssText = 'position:absolute;width:8px;height:8px;background:#fff;border:1.5px solid #217346;border-radius:1px;pointer-events:none;'
      wrap.appendChild(el)
      this.selHandles.push({ el, dir })
    }
    const rot = document.createElement('div')
    rot.className = 'ov-img-rotate'
    rot.style.cssText = 'position:absolute;width:11px;height:11px;background:#fff;border:1.5px solid #217346;border-radius:50%;pointer-events:none;'
    wrap.appendChild(rot)
    this.selRotateHandle = rot
  }
  private hideSelection(): void {
    if (this.selWrap) this.selWrap.style.display = 'none'
  }
}

function cellRect(renderer: CanvasRenderer, row: number, col: number) {
  return {
    left: renderer.metrics.colLeft(col),
    top: renderer.metrics.rowTop(row),
    width: renderer.metrics.colWidth(col),
    height: renderer.metrics.rowHeight(row),
  }
}

function setQuad(el: HTMLElement, left: number, top: number, w: number, h: number) {
  el.style.left = left + 'px'
  el.style.top = top + 'px'
  el.style.width = Math.max(0, w) + 'px'
  el.style.height = Math.max(0, h) + 'px'
}

/** 把元素定位到所在象限容器内的相对坐标(冻结方向不减滚动量) */
function placeInQuad(
  el: HTMLElement,
  rect: { left: number; top: number; width: number; height: number },
  quad: Quad,
  fw: number,
  fh: number,
  view: ViewState,
) {
  const x = quad === 'main' || quad === 'frow' ? rect.left - fw - view.scrollX : rect.left
  const y = quad === 'main' || quad === 'fcol' ? rect.top - fh - view.scrollY : rect.top
  el.style.left = x + 'px'
  el.style.top = y + 'px'
  el.style.width = rect.width + 'px'
  el.style.height = rect.height + 'px'
}
