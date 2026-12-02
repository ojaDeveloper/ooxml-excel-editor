/**
 * ViewerController(框架无关)—— 接管"交互式网格"的渲染引擎 + 选区 + 交互,供 Vue / React 壳共用。
 *
 * 职责: renderer 生命周期、view 状态(滚动/缩放/尺寸)、render 调度(rAF)、measure、spacer 尺寸、
 * 列宽行高拖拽/自适应、叠加层(OverlayManager)、几何 API(rectOf);
 * 选区模型(anchor/active/mode)、鼠标/键盘交互、命中检测、悬停 tooltip、复制、滚动到视图。
 * find/filter 仍在壳里(通过 renderer + 本控制器选区方法操作),A2c 再下沉。
 *
 * 与框架的桥接全走 hooks: onRenderer(把 renderer 镜像回壳的响应式)、onRenderTick(壳据此重算 overlay slot)、
 * onSelectionChange(壳据此 +1 让选区相关计算属性重算)、onCellClick/onCellDblClick/onHyperlink/onFilterButton/onTooltip
 * (交互回调,壳决定 emit / 插件派发 / 策略)。壳不需镜像 contentSize/selection —— 直接读控制器。
 */
import type { BorderEdge, CellModel, CellStyle, CellStyleOverride, ColumnInfo, ConditionalRule, DataValidationRule, HAlign, ImageAnchor, MergeRange, PageSetupModel, PivotFilterRule, PivotSummary, PivotTableLayout, PivotTableModel, ProtectedRange, RowInfo, SheetBackground, SheetModel, VAlign, WatermarkModel, WorkbookModel } from '../model/types'
import { cellKey } from '../model/types'
import { setCellValue, setImageRect, cloneImageAnchor } from '../model/mutations'
import { pxToEmu, emuToPx } from '../layout/units'
import { deleteIntersectsMerge } from '../model/structure'
import { detectHeaderFreezeRows } from '../model/freeze-header'
import { anchorRect } from '../overlay/anchor'
import type { EditConfig } from '../edit/types'
import { resolveEditable, canEditDimension, normalizeDimTarget, isCellLocked } from '../edit/permissions'
import { cloneWorkbook, trackUnfilteredRows } from '../model/clone'
import { EditController, type EditControllerHost, type EditEventName } from '../edit/edit-controller'
import { builtinFormulaEngineFactory } from '../formula/builtin'
import type { CellValue, SheetToJSONOptions } from '../model/data-access'
import { getCellValue, getCellText } from '../model/data-access'
import { computeFillSeries, generateSeries, type SeriesSpec } from '../edit/autofill'
import { inferFlashFill } from '../edit/flash-fill'
import { parseImageDpi, computeInsertSize } from '../edit/image-dpi'
import { compressImageBlob, OVERSIZE_BYTES } from '../edit/image-compress'
import { ImageOversizeDialogHost } from './image-oversize-dialog-host'
import { offsetFormulaRefs } from '../formula/refs'
import { SeriesDialogHost } from './series-dialog-host'
import type { CellSnapshot } from '../model/snapshot'
import { inspectCell, type CellInspection } from '../model/inspect'
// 模板样式 overlay 在壳层做(controller 不直接持有),保留 import 给类型链或后续重新接入用
// import { applyStyleTemplate } from '../template/style-overlay'
import { CellEditorHost } from '../edit/editor-host'
import { ContextMenuHost, type MenuItem } from '../edit/context-menu'
import { PivotDialogHost, PivotFieldPanelHost, type PivotFieldOption, type PivotOutputChoice } from './pivot-dialog-host'
import { PasteConfigDialogHost } from './paste-config-host'
import { ReadOnlyPromptHost } from './readonly-prompt-host'
import { ValidationPromptHost } from './validation-prompt-host'
import { findValidationRuleAt, liveListOptions } from '../edit/data-validation'
import { GridAccessibility } from './grid-accessibility'
import { ConditionalFormatDialogHost } from './conditional-format-dialog-host'
import { NumberFormatDialogHost } from './number-format-dialog-host'
import { CommentDialogHost } from './comment-dialog-host'
import { PageSetupDialogHost } from './page-setup-dialog-host'
import { BackgroundDialogHost } from './background-dialog-host'
import { SortDialogHost } from './sort-dialog-host'
import { parseClipboardHtml } from '../edit/clipboard-html'
import { serializeSnapshot, encodeSnapshot, parseSnapshotHtml, withoutImages, bytesToB64, CLIP_IMAGE_BUDGET_BYTES } from '../edit/clipboard-snapshot'
import { writeClipboard } from '../edit/clipboard-write'
import { type PasteBehavior, DEFAULT_PASTE_BEHAVIOR, PASTE_PRESET_VALUES_ONLY } from '../edit/paste-behavior'
import { LightboxHost } from './lightbox-host'
import { AttachmentDialogHost } from './attachment-dialog-host'
import { PrintPreviewDialogHost } from './print-preview-dialog-host'
import { InsertFunctionDialogHost } from './insert-function-dialog-host'
import { DataValidationDialogHost } from './data-validation-dialog-host'
import { RemoveDuplicatesDialogHost } from './remove-duplicates-dialog-host'
import { TextToColumnsDialogHost } from './text-to-columns-dialog-host'
import { ProtectSheetDialogHost } from './protect-sheet-dialog-host'
import { ProtectWorkbookDialogHost } from './protect-workbook-dialog-host'
import { AllowEditRangesDialogHost, type AllowEditRangeRow } from './allow-edit-ranges-dialog-host'
import { TaskPaneHost, type TaskPaneData } from './task-pane-host'
import { FilterPopupHost } from './filter-popup-host'
import { inferFilterColType, resolveDynamicCondition, matchesCondition, type FilterCondition, type FilterCellValue } from './filter-engine'
import { searchWorkbook, buildMatcher, type FindHit, type FindScope, type FindDirection, type FindLookIn } from './find-engine'
import { FindReplaceDialogHost } from './find-replace-dialog-host'
import { parseFormula } from '../formula/builtin/parse'
import { evalAst, type RefResolver } from '../formula/builtin/eval'
import { scalarOf, isErr } from '../formula/builtin/values'
import type { CellEditorContext, EditorCommitValue, EditorResolver } from '../edit/editor-context'
import { defaultCellEditor } from '../edit/default-editor'
import { CanvasRenderer, type CellImageFit, type RendererOptions, type ViewState } from '../render/canvas-renderer'
import { MAX_GRID_ROWS, MAX_GRID_COLS } from '../layout/grid-metrics'
import { invalidateAutofit } from '../layout/autofit'
import { toHex6 } from '../format/color'
import { OverlayManager, IMAGE_HANDLE_DIRS, type OverlayQuads, type ImageHandleDir } from './overlay-manager'
import { WorkbookExporter, type ExporterHost } from '../export/exporter'
import type { ImageExportOptions, PdfExportOptions, PrintOptions } from '../export/types'
import type { XlsxExportOptions } from '../export/xlsx-writer'
import type { CreatePivotTableOptions, PermissionDeniedPayload } from '../plugin'

export type Cell = { row: number; col: number }
export interface TooltipState {
  text: string
  x: number
  y: number
  kind: 'overflow' | 'comment'
}

/** 查找状态快照(供壳渲染查找和替换对话框) */
export interface FindState {
  query: string
  matchCase: boolean
  wholeCell: boolean
  count: number
  index: number
  /** 替换文本(1.11.0;替换功能需 editable) */
  replace: string
  /** WPS「查找和替换」深化(1.16.1) */
  scope: FindScope
  direction: FindDirection
  lookIn: FindLookIn
  wildcard: boolean
}

/** 列筛选:按值(去重复选)或按条件(数字/文本/日期/前十项/平均)。1.16.0 */
type ColumnFilter = { values: Set<string> } | { cond: FilterCondition }
type SheetFilterState = { columns: Map<number, ColumnFilter>; hidden: Map<number, boolean> }

export interface ViewerControllerEls {
  canvas: HTMLCanvasElement
  /** 量可视区尺寸用 */
  renderArea: HTMLElement
  /** 原生滚动容器 */
  scroller: HTMLElement
  /** 撑开滚动范围的占位元素(控制器直接设其宽高) */
  spacer: HTMLElement
  /** 叠加层四象限 */
  overlays: OverlayQuads
  /** 单元格编辑器挂载层(在格 + overlay 之上;E2) */
  editorSlot: HTMLElement
}

export interface ViewerControllerHooks {
  /** renderer 重建时回调,壳据此镜像到响应式(保持现有 renderer.value 读法 + chrome 响应) */
  onRenderer: (renderer: CanvasRenderer | null) => void
  /** 每次绘制后回调,壳据此 +1 让 overlay slot 重算位置 */
  onRenderTick: () => void
  /** 选区模型变化(壳据此 +1 让 selection/activeCell/stats 等计算属性重算) */
  onSelectionChange: () => void
  /** 单击单元格(壳 emit 'cell-click' + 派发插件) */
  onCellClick: (row: number, col: number, text: string) => void
  /** 双击单元格(壳 emit 'cell-dblclick') */
  onCellDblClick: (row: number, col: number, text: string) => void
  /** 单击超链接(壳 emit 'hyperlink-click' + 按 openLinks 决定是否 window.open) */
  onHyperlink: (url: string, cell: Cell) => void
  /** 悬停提示变化(壳渲染 tooltip DOM) */
  onTooltip: (tip: TooltipState | null) => void
  /** 查找状态变化(壳据此 +1 让 FindBar / 工具栏重算) */
  onFindChange: () => void
  /** 筛选状态/浮层变化(壳据此 +1 让 FilterPopup / 工具栏重算) */
  onFilterChange: () => void
  /** core 里新增/切换工作表时通知壳同步 activeSheet。 */
  onActiveSheetChange?: (index: number) => void
  /** core 手势(触屏 pinch / 双击)改了缩放时通知壳同步缩放显示(工具栏 %)。1.16.2 */
  onZoomChange?: (zoom: number) => void
  /** 编辑事件(cell-change/edit-start/edit-commit;壳转 emit + 插件派发) */
  onEditEvent: (event: EditEventName, payload: unknown) => void
  /** 右键菜单触发前(Plan C):用户可调 `preventDefault()` 阻止内置菜单弹出(然后自渲染) */
  onContextMenuBefore?: (payload: ContextMenuBeforePayload) => void
  /** 右键菜单"展示"通知(Plan C):无论内置是否弹都触发,供壳自渲染或事件流串到业务 */
  onContextMenuShow?: (payload: ContextMenuShowPayload) => void
}

/** 右键菜单上下文(单格/选区 + 活动格 + 当前表/簿 + editable 闸门态) */
export interface ContextMenuCtx {
  range: MergeRange
  single: boolean
  activeCell: Cell
  sheet: SheetModel
  workbook: WorkbookModel
  editable: boolean
}
/** 用户 transform:在内置 items 上做加 / 减 / 重排;返新数组生效,返 undefined 用原样 */
export type ContextMenuTransform = (ctx: ContextMenuCtx, items: MenuItem[]) => MenuItem[] | undefined | void
export interface ContextMenuBeforePayload {
  event: MouseEvent
  ctx: ContextMenuCtx
  items: MenuItem[]
  preventDefault: () => void
}
export interface ContextMenuShowPayload {
  x: number
  y: number
  ctx: ContextMenuCtx
  items: MenuItem[]
}

const BLANK = '(空白)'

// ===== 表格样式画廊(applyTableStyle)配色 =====
const TABLE_STYLE_COLORS: Record<string, string> = {
  green: '#217346', blue: '#2b6cb0', orange: '#c05621', red: '#b42318', purple: '#7030a0', teal: '#0e7c86', gray: '#6b7280',
}
/** 把 hex 向白色混合(t=0→原色,t=1→白)。 */
function mixWhite(hex: string, t: number): string {
  const n = hex.replace('#', '')
  const ch = (i: number) => parseInt(n.slice(i, i + 2), 16)
  const m = (c: number) => Math.round(c + (255 - c) * t).toString(16).padStart(2, '0')
  return '#' + m(ch(0)) + m(ch(2)) + m(ch(4))
}
/** 把 hex 向黑色压暗(t=0→原色,t=1→黑)。 */
function darkenHex(hex: string, t: number): string {
  const n = hex.replace('#', '')
  const ch = (i: number) => parseInt(n.slice(i, i + 2), 16)
  const m = (c: number) => Math.round(c * (1 - t)).toString(16).padStart(2, '0')
  return '#' + m(ch(0)) + m(ch(2)) + m(ch(4))
}
/** Blob → data:URL(浮动图插入需 src 让 overlay 解码渲染)。 */
function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const fr = new FileReader()
    fr.onload = () => resolve(String(fr.result))
    fr.onerror = () => reject(fr.error)
    fr.readAsDataURL(blob)
  })
}
/** 解码图片自然像素尺寸(用于原图尺寸插入);失败兜底 120×90。 */
function decodeImageSize(src: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    if (typeof Image === 'undefined') { resolve({ width: 120, height: 90 }); return }
    const img = new Image()
    img.onload = () => resolve({ width: img.naturalWidth || 120, height: img.naturalHeight || 90 })
    img.onerror = () => resolve({ width: 120, height: 90 })
    img.src = src
  })
}

/** 解析表格样式预设 → { h: 表头底, ht: 表头字, b: 隔行底, border: 边框 }。 */
function resolveTableStyle(preset: string): { h: string; ht: string; b: string; border: string } {
  if (preset === 'plain') return { h: '#6b7280', ht: '#ffffff', b: '#f3f4f6', border: '#c8ccd0' }
  const [color, tone = 'medium'] = preset.split('-')
  const base = TABLE_STYLE_COLORS[color] ?? TABLE_STYLE_COLORS.green
  if (tone === 'light') return { h: mixWhite(base, 0.82), ht: darkenHex(base, 0.15), b: mixWhite(base, 0.93), border: mixWhite(base, 0.55) }
  if (tone === 'dark') return { h: darkenHex(base, 0.25), ht: '#ffffff', b: mixWhite(base, 0.78), border: base }
  return { h: base, ht: '#ffffff', b: mixWhite(base, 0.88), border: '#c8ccd0' } // medium
}

export class ViewerController {
  /** 当前渲染器(壳通过 onRenderer 镜像) */
  renderer: CanvasRenderer | null = null
  /** 视图状态(滚动/缩放/尺寸);壳与控制器共享同一对象 */
  readonly view: ViewState = { scrollX: 0, scrollY: 0, width: 0, height: 0, zoom: 1 }

  private overlays: OverlayManager
  private sheet: SheetModel | null = null
  private rafId = 0
  private contentW = 0
  private contentH = 0
  /** 虚拟外推行/列数(滚动出空行/空列;只增不减,封顶 Excel 上限)。不动 dimension/文件。 */
  private virtualRows = 0
  private virtualCols = 0

  // ---- 导出上下文(供 WorkbookExporter 取数) ----
  private workbook: WorkbookModel | null = null
  private writeContext = 0
  private disposed = false
  private activeIndex = 0
  private rendererOpts: RendererOptions = {}
  /** 下载默认文件名(壳可随 props 更新) */
  fileName: string | undefined = undefined
  /** 右键上下文菜单宿主(G3;body 级 DOM,框架无关) */
  private menuHost = new ContextMenuHost()
  private lightbox = new LightboxHost()
  private attachmentDialog = new AttachmentDialogHost()
  private printPreview = new PrintPreviewDialogHost()
  private insertFnDialog = new InsertFunctionDialogHost()
  private dvDialog = new DataValidationDialogHost()
  private removeDupDialog = new RemoveDuplicatesDialogHost()
  private t2cDialog = new TextToColumnsDialogHost()
  private protectSheetDialog = new ProtectSheetDialogHost()
  private protectWbDialog = new ProtectWorkbookDialogHost()
  private allowRangesDialog = new AllowEditRangesDialogHost()
  private taskPane = new TaskPaneHost()
  private pivotDialog = new PivotDialogHost()
  private pivotPanel = new PivotFieldPanelHost()
  private pasteConfigDialog = new PasteConfigDialogHost()
  private readonlyPrompt = new ReadOnlyPromptHost()
  private validationPrompt = new ValidationPromptHost()
  private readonly gridAccessibility: GridAccessibility
  private cfDialog = new ConditionalFormatDialogHost()
  private numFmtDialog = new NumberFormatDialogHost()
  private commentDialog = new CommentDialogHost()
  private pageSetupDialog = new PageSetupDialogHost()
  private backgroundDialog = new BackgroundDialogHost()
  private seriesDialog = new SeriesDialogHost()
  private sortDialog = new SortDialogHost()
  private imageOversizeDialog = new ImageOversizeDialogHost()
  /** 当前输入提示气泡的签名(格+位置),变了才重建,避免每帧 render 抖动 */
  private bubbleSig = ''
  /** 用户新建条件格式规则的自增序号(派 id `cf-u<n>`,只增不减,session 内唯一) */
  private cfSeq = 0
  /** 格式刷(1.12.0):采样到的样式(armed 时非空)+ 是否连续刷 */
  private painterStyle: CellStyleOverride | null = null
  private painterSticky = false
  /** 透视表"活刷新"重入兜底:recompute 内部 setCellValue 不再触发 onModelChange,此旗保险。 */
  private pivotRefreshing = false
  private lightboxEnabled = true
  /** 用户的右键菜单 transform 回调(Plan C):`(ctx, items) => MenuItem[] | undefined` */
  private ctxMenuTransform: ContextMenuTransform | null = null
  /** 原始 .xlsx 字节(壳加载时注入;供高保真 overlay 导出重载原件) */
  private sourceBuffer: ArrayBuffer | null = null
  /** 壳在加载后注入原始字节(供 exportXlsx({fidelity:'overlay'}) 重载原件叠加编辑) */
  setSourceBuffer(buf: ArrayBuffer | null): void {
    this.sourceBuffer = buf
  }
  private exporter: WorkbookExporter

  // ---- 选区模型 ----
  private selAnchor: Cell | null = null // 固定角(扩选时不动)
  private selActive: Cell | null = null // 活动角(移动/扩选时变)
  private selMode: 'range' | 'rows' | 'cols' = 'range'
  /** 不连续多区域(1.13.0):Ctrl+点击已提交的"附加选区";当前(anchor/active)是活动区,总选区 = 这些 + 当前。 */
  private selRanges: MergeRange[] = []

  // ---- 拖拽态 ----
  private dragMode: 'none' | 'cell' | 'row' | 'col' | 'resize-col' | 'resize-row' | 'image' | 'image-resize' | 'image-rotate' | 'image-crop' | 'fill' = 'none'
  /** 自动填充(1.10.0):拖拽起点的源选区 + 当前目标范围 + 方向 */
  private fillBase: MergeRange | null = null
  private fillRange: MergeRange | null = null
  private fillDir: 'down' | 'up' | 'right' | 'left' = 'down'
  private resizeTarget = -1 // 正在拖拽改宽高的列/行索引
  // 图片拖拽态(E6)
  private imageDragIdx = -1
  private imageDragStartRect: { left: number; top: number; width: number; height: number } | null = null
  private imageDragStartMouse = { x: 0, y: 0 }
  private imageDragBefore: ImageAnchor | null = null
  /** 当前选中的浮动图 index(-1 无);画选框+8 控制点、resize 用。 */
  private selectedImageIdx = -1
  /** image-resize 拖拽:抓的是哪个控制点方向。 */
  private imageResizeDir: ImageHandleDir | null = null
  /** 裁剪模式:正在裁剪的浮动图 index(-1 非裁剪);此时拖控制点=裁剪而非缩放。 */
  private cropModeIdx = -1
  private imageCropStart: { l: number; t: number; r: number; b: number } | null = null
  private resizeStartPos = 0 // 起始鼠标坐标(px)
  private resizeStartSize = 0 // 起始宽/高(px,zoom 后)
  private resizeStartInfo: ColumnInfo | RowInfo | null = null // 拖拽起始的列/行维度信息(克隆,供 undo)
  private resizeStartModelSize = 0 // 拖拽起始的模型 px 尺寸(非缩放,dim-change 事件用)
  private dragMoved = false
  private dragStartXY: { x: number; y: number } | null = null // mousedown 起点(死区判定:超 3px 才算拖动)

  // ---- 查找态 ----
  private findQuery = ''
  private findReplace = ''
  private findMatchCase = false
  private findWholeCell = false
  private findScope: FindScope = 'sheet'
  private findDirection: FindDirection = 'row'
  private findLookIn: FindLookIn = 'value'
  private findWildcard = false
  private findHits: FindHit[] = [] // 跨表命中(工作簿范围含多表)
  private findIndex = -1 // 全局命中下标(跨表)
  /** 跨表跳转:切表后待定位的命中(rebuild 重跑查找后应用) */
  private pendingFindFocus: { sheet: number; row: number; col: number } | null = null
  /** WPS 查找和替换对话框(框架无关 DOM,三壳共用)。1.16.1 */
  private findDialog = new FindReplaceDialogHost()

  // ---- 自动筛选态(仅作用于当前表) ----
  private filterState = new Map<number, ColumnFilter>() // active sheet
  private filterPopupHost = new FilterPopupHost()
  private filterOrigHidden = new Map<number, boolean>() // 行 → 原始 hidden(首次筛选前快照)
  private sheetFilters = new Map<SheetModel, SheetFilterState>()

  // ---- 排序态(仅作用于当前表;rebuild 时重置) ----
  private sortCol = -1
  private sortDir: 'asc' | 'desc' | null = null

  // ---- 编辑配置(默认只读;E0 只做闸门,后续阶段在此扩展) ----
  private editCfg: EditConfig = {}
  /** 编辑底座(命令栈/快照/事件;E1) */
  readonly edit: EditController
  /** 单元格编辑器宿主(E2) */
  private editorHost: CellEditorHost
  /** 按格解析编辑器(壳合并 plugin.editor + prop.editor 后注入;E2) */
  private editorResolver?: EditorResolver
  /** paste 事件处理器(绑在 scroller 上;Ctrl+V 走它拿**原始**剪贴板 HTML,避开 clipboard.read() 的净化) */
  private readonly onPasteHandler = (e: ClipboardEvent) => this.onPaste(e)

  // ---- 触屏手势(1.16.2:手机端只读高保真查看)----
  // 单指平移交给原生 scroller(touch-action: pan-x pan-y),双指走 pinch 缩放,双击切缩放。
  // 坐标/缩放全走既有 setZoom(保持视口中心),不碰 DPR/命中数学,零回归。
  private pinching = false
  private pinchStartDist = 0
  private pinchStartZoom = 1
  private lastTapTime = 0
  private lastTapX = 0
  private lastTapY = 0
  private touchDist(e: TouchEvent): number {
    const a = e.touches[0], b = e.touches[1]
    return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)
  }
  /** 手势请求缩放:立即 setZoom(即时顺滑重绘)+ 通知壳同步显示。clamp 0.3–3(比下拉 0.5–2 宽,方便手机看清)。 */
  private requestZoom(z: number): void {
    z = Math.min(3, Math.max(0.3, z))
    this.setZoom(z)
    this.hooks.onZoomChange?.(z)
  }
  private readonly onTouchStartHandler = (e: TouchEvent) => {
    if (e.touches.length === 2) {
      this.pinching = true
      this.pinchStartDist = this.touchDist(e)
      this.pinchStartZoom = this.view.zoom
      e.preventDefault() // 双指:接管 pinch,阻止原生滚动/页面缩放
    }
  }
  private readonly onTouchMoveHandler = (e: TouchEvent) => {
    if (this.pinching && e.touches.length === 2) {
      e.preventDefault()
      const d = this.touchDist(e)
      if (this.pinchStartDist > 0) this.requestZoom(this.pinchStartZoom * (d / this.pinchStartDist))
    }
  }
  private readonly onTouchEndHandler = (e: TouchEvent) => {
    if (this.pinching) { if (e.touches.length < 2) this.pinching = false; return }
    // 双击(单指快速两次、位置相近)→ 在 100% ↔ 200% 间切换,方便手机快速放大看清
    if (e.touches.length === 0 && e.changedTouches.length === 1) {
      const t = e.changedTouches[0]
      const now = typeof performance !== 'undefined' ? performance.now() : 0
      if (now - this.lastTapTime < 300 && Math.abs(t.clientX - this.lastTapX) < 30 && Math.abs(t.clientY - this.lastTapY) < 30) {
        this.requestZoom(this.view.zoom < 1.5 ? 2 : 1)
        this.lastTapTime = 0
        e.preventDefault()
      } else {
        this.lastTapTime = now
        this.lastTapX = t.clientX
        this.lastTapY = t.clientY
      }
    }
  }

  constructor(
    private els: ViewerControllerEls,
    private hooks: ViewerControllerHooks,
  ) {
    this.gridAccessibility = new GridAccessibility(els.scroller)
    this.overlays = new OverlayManager(els.overlays, (file) => this.attachmentDialog.open(file))
    const host: ExporterHost = {
      getWorkbook: () => this.workbook,
      getActiveIndex: () => this.activeIndex,
      getLiveRenderer: () => this.renderer,
      getRendererOpts: () => this.rendererOpts,
      getFileName: () => this.fileName,
      getSourceBuffer: () => this.sourceBuffer,
      isPivotEnabled: () => !!this.editCfg.pivotTable,
    }
    this.exporter = new WorkbookExporter(host)

    const editHost: EditControllerHost = {
      getSheet: () => this.sheet,
      getWorkbook: () => this.workbook,
      getDate1904: () => this.workbook?.date1904 ?? false,
      isEditable: (row, col) => this.isCellEditable(row, col),
      onValidationViolation: (v) => this.validationPrompt.showError(v.errorStyle, v.message, v.title),
      beforeStructureChange: (sheet) => {
        if (sheet) this.resetFilter(sheet)
        else this.clearFilterState()
        this.renderer?.setFilteredCols(new Set(this.filterState.keys()))
      },
      isEditingEnabled: () => !!this.editCfg.editable,
      getActiveSheetIndex: () => this.activeIndex,
      isRecalcEnabled: () => !!this.editCfg.editable && !!this.editCfg.recalc,
      getEngineFactory: () =>
        this.editCfg.editable && this.editCfg.recalc
          ? (this.editCfg.formulaEngine ?? builtinFormulaEngineFactory)
          : null,
      onModelChange: () => {
        this.refreshPivotsAfterEdit() // 源数据改动 → 透视表"活刷新"(在重算 metrics 之前改完模型)
        this.renderer?.rebuildMetrics()
        this.refreshContentSize()
        this.render()
      },
      rebuildOverlays: () => {
        if (this.sheet && this.renderer) void this.overlays.build(this.sheet, this.renderer, this.view)
      },
      emit: (event, payload) => this.emitEditEvent(event, payload),
    }
    this.edit = new EditController(editHost)
    this.editorHost = new CellEditorHost(els.editorSlot, (row, col) => this.rectOf(row, col))
    // Ctrl+V 走 paste 事件:e.clipboardData 给的是原始未净化 HTML(WPS 的 <style>/VML 都在);
    // clipboard.read()(pasteFromClipboard 用)会净化删掉 <style>/注释 → 丢格式/数字格式/内嵌图。
    els.scroller.addEventListener('paste', this.onPasteHandler)
    // 触屏手势(pinch 缩放 / 双击):passive:false 才能 preventDefault 接管双指
    els.scroller.addEventListener('touchstart', this.onTouchStartHandler, { passive: false })
    els.scroller.addEventListener('touchmove', this.onTouchMoveHandler, { passive: false })
    els.scroller.addEventListener('touchend', this.onTouchEndHandler, { passive: false })
  }

  /** 切表/换簿/主题变化: 清状态,重建渲染器,重置滚动,量尺寸,建叠加层,绘制,按需重跑查找 */
  rebuild(sheet: SheetModel, workbook: WorkbookModel, zoom: number, opts: RendererOptions): void {
    if (this.workbook !== workbook || this.sheet !== sheet) this.writeContext++
    this.attachmentDialog.dispose()
    // 先清状态(选区作废;查找命中作废但保留 query 以便新表重跑;tooltip 隐藏)
    this.selAnchor = null
    this.selActive = null
    this.selMode = 'range'
    this.selectImage(-1) // 切表/换簿:图片选中态作废
    this.hooks.onSelectionChange()
    this.findHits = []
    this.findIndex = -1
    this.hooks.onTooltip(null)
    this.sortCol = -1
    this.sortDir = null
    this.editorHost.unmount() // 卸掉活动编辑器
    this.edit.reset() // 切表/换簿:命令栈 + 编辑态作废
    const freshWorkbook = this.workbook !== workbook // 换新簿 vs 仅切表
    if (freshWorkbook) this.releaseFilterStates()
    if (freshWorkbook || this.sheet !== sheet) this.filterPopupHost.close()
    const saved = this.sheetFilters.get(sheet) ?? { columns: new Map(), hidden: new Map() }
    this.sheetFilters.set(sheet, saved)
    this.filterState = saved.columns
    this.filterOrigHidden = saved.hidden

    this.sheet = sheet
    this.workbook = workbook
    if (freshWorkbook) {
      this.edit.resetDirtyBaseline() // 换新簿:作废 baseline + 清脏(切表保留)
      this.edit.refreshEngine() // 换新簿:为新簿重建公式引擎(切表不重建)
    }
    this.activeIndex = Math.max(0, workbook.sheets.indexOf(sheet))
    this.rendererOpts = opts
    this.renderer = new CanvasRenderer(this.els.canvas, sheet, workbook, zoom, {
      ...opts,
      onNeedsRedraw: () => this.scheduleRender(), // WPS 内嵌图异步解码完触发重绘
      isEditable: (r, c) => this.isCellEditable(r, c), // Phase C 2026-06-08: 让渲染层感知 editable
    })
    this.renderer.showFillHandle = !!this.editCfg.editable // 自动填充柄(1.10.0):editable 才画
    this.renderer.setShowAllComments(this.showAllCommentsOn) // 审阅「显示批注」态跨切表保留
    this.renderer.setFilteredCols(new Set(this.filterState.keys()))
    this.hooks.onRenderer(this.renderer)
    this.view.zoom = zoom
    this.view.scrollX = 0
    this.view.scrollY = 0
    this.virtualRows = 0 // 换表/换簿:虚拟范围归零,measure() 据新视口重算
    this.virtualCols = 0
    for (const { anchor } of sheet.attachments ?? []) {
      this.virtualRows = Math.max(this.virtualRows, anchor.from.row + 1, (anchor.to?.row ?? 0) + 1)
      this.virtualCols = Math.max(this.virtualCols, anchor.from.col + 1, (anchor.to?.col ?? 0) + 1)
    }
    if (this.virtualRows || this.virtualCols) this.renderer.setVirtualExtent(this.virtualRows, this.virtualCols)
    this.els.scroller.scrollLeft = 0
    this.els.scroller.scrollTop = 0
    this.refreshContentSize()
    this.measure()
    this.overlays.build(sheet, this.renderer, this.view)
    this.hooks.onFilterChange()
    this.render()
    if (this.findQuery) {
      this.recomputeFind() // 新表上重跑当前查找(工作簿范围时命中集不变;工作表范围时换成新表命中)
      this.resolvePendingFindFocus() // 跨表跳转:落位到目标命中
    }
  }

  /** 立即绘制(取消挂起的 rAF)。绘制 + 定位叠加层 + 通知 tick。 */
  render(): void {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId)
      this.rafId = 0
    }
    const r = this.renderer
    if (!r) return
    r.setSelection(this.getSelection())
    r.setExtraSelection(this.selRanges) // 不连续多选附加区(1.13.0)
    r.render(this.view)
    if (this.sheet) {
      this.overlays.position(this.sheet, r, this.view)
      const active = this.selActive ?? { row: 0, col: 0 }
      this.gridAccessibility.update(this.sheet.name, this.sheet.dimension.rows, this.sheet.dimension.cols,
        active.row, active.col, r.cellText(active.row, active.col), !this.isCellEditable(active.row, active.col))
    }
    this.editorHost.position() // 活动编辑器随滚动/缩放跟随(无则 no-op)
    this.updateValidationBubble() // 输入提示气泡随选区/滚动跟手(无则 no-op)
    if (this.taskPane.isOpen()) this.taskPane.refresh() // 任务窗格随选区/滚动更新(签名去重)
    this.hooks.onRenderTick()
  }

  /** 合并到下一帧绘制(滚动/拖选高频时,每帧最多一次) */
  scheduleRender(): void {
    if (this.rafId) return
    this.rafId = requestAnimationFrame(() => {
      this.rafId = 0
      this.render()
    })
  }

  /** 量可视区尺寸 */
  measure(): void {
    this.view.width = this.els.renderArea.clientWidth
    this.view.height = this.els.renderArea.clientHeight
    this.recomputeVirtualExtent() // 视口变 → 至少留一屏空行/列可滚
  }

  /** 同步滚动量(壳的 scroll 事件里调) */
  setScroll(scrollX: number, scrollY: number): void {
    this.view.scrollX = scrollX
    this.view.scrollY = scrollY
    this.recomputeVirtualExtent() // 滚到底自动延伸出更多空行/列(spacer 增长 → 无限感)
    this.scheduleRender()
  }

  /** 当前缩放(壳 watch 用它去重,避免 pinch 已改 core 后 watch 再回调一次 setZoom 双重渲染)。 */
  getZoom(): number { return this.view.zoom }

  /** 缩放: 保持视口中心相对内容的比例,避免跳到左上角 */
  setZoom(zoom: number): void {
    const r = this.renderer
    const sc = this.els.scroller
    if (!r) return
    const ratioX = this.contentW ? (sc.scrollLeft + sc.clientWidth / 2) / this.contentW : 0
    const ratioY = this.contentH ? (sc.scrollTop + sc.clientHeight / 2) / this.contentH : 0
    r.setZoom(zoom)
    this.view.zoom = zoom
    this.recomputeVirtualExtent() // 缩放改变可见行列数 → 虚拟范围按需延伸
    this.refreshContentSize() // 先把 spacer 撑到新尺寸,再设滚动(无需等框架 tick)
    sc.scrollLeft = Math.max(0, ratioX * this.contentW - sc.clientWidth / 2)
    sc.scrollTop = Math.max(0, ratioY * this.contentH - sc.clientHeight / 2)
    this.view.scrollX = sc.scrollLeft
    this.view.scrollY = sc.scrollTop
    this.render()
  }

  /** 拖拽改列宽(px) */
  setColWidthPx(col: number, px: number): void {
    this.renderer?.setColWidthPx(col, px)
    this.refreshContentSize()
    this.scheduleRender()
  }
  /** 拖拽改行高(px) */
  setRowHeightPx(row: number, px: number): void {
    this.renderer?.setRowHeightPx(row, px)
    this.refreshContentSize()
    this.scheduleRender()
  }
  /** 双击列边界: 自适应列宽(editable 时入命令栈/发事件/记脏) */
  autoFitColumn(col: number): void {
    if (this.editCfg.editable) this.beginResizeRecord('col', col)
    this.renderer?.autoFitColumn(col)
    this.refreshContentSize()
    this.render()
    if (this.editCfg.editable) this.endResizeRecord('col', col)
  }
  /** 双击行边界: 自适应行高(editable 时入命令栈/发事件/记脏) */
  autoFitRow(row: number): void {
    if (this.editCfg.editable) this.beginResizeRecord('row', row)
    this.renderer?.autoFitRow(row)
    this.refreshContentSize()
    this.render()
    if (this.editCfg.editable) this.endResizeRecord('row', row)
  }

  // ---- 维度 / 脏状态 命令式 API(E3.5;Phase B 多形态 2026-06-08) ----
  /**
   * 程序化设列宽 (px, 模型单位/非缩放). Phase B 2026-06-08:
   * target 接 `number | number[] | {from,to}` (DimTarget). 多 index 时聚合成单次 undo.
   * editable 时走命令栈;strictDimensions=true 时该列至少 1 格在白名单内才生效.
   * 返回**成功条数** (0 = 全部 skip / editable=false).
   */
  setColumnWidth(target: import('../edit/types').DimTarget, width: number): number {
    const sheet = this.sheet
    if (!sheet) return 0
    const indices = normalizeDimTarget(target)
    return this.edit.setDimensions('col', indices, width, (i) => canEditDimension(sheet, 'col', i, this.editCfg))
  }
  /** 程序化设行高 (px, 模型单位/非缩放). 同 setColumnWidth, 维度 = 'row'. */
  setRowHeight(target: import('../edit/types').DimTarget, height: number): number {
    const sheet = this.sheet
    if (!sheet) return 0
    const indices = normalizeDimTarget(target)
    return this.edit.setDimensions('row', indices, height, (i) => canEditDimension(sheet, 'row', i, this.editCfg))
  }
  /**
   * 批量 autoFit 列宽 (Phase B 2026-06-08). target 不传 = 整表; 传 DimTarget = 选定列.
   * 单 index 走 autoFitColumn (含 resize-record); 多 index 单次 restore-wb undo + 循环 autofit.
   * 返回成功条数.
   */
  autoFitColumns(target?: import('../edit/types').DimTarget): number {
    const sheet = this.sheet
    const r = this.renderer
    if (!sheet || !r) return 0
    const indices = target === undefined ? Array.from({ length: sheet.dimension.cols }, (_, i) => i) : normalizeDimTarget(target)
    const allowed = indices.filter((i) => i >= 0 && canEditDimension(sheet, 'col', i, this.editCfg))
    const denied = indices.filter((i) => i >= 0 && !canEditDimension(sheet, 'col', i, this.editCfg))
    if (denied.length) {
      this.hooks.onEditEvent('permission-denied', { reason: 'dimension', cells: [], dims: { axis: 'col', indices: denied }, message: `${denied.length} 列未覆盖白名单,autoFit 跳过` })
    }
    if (!allowed.length) return 0
    if (allowed.length === 1) {
      this.autoFitColumn(allowed[0])
      return 1
    }
    // 多列: 单次快照, 循环 autoFit (renderer.autoFitColumn 内部直接写 sheet.columns); 一次 undo
    const wb = this.workbook
    if (!wb) return 0
    this.edit.ensureBaseline()
    const snap = cloneWorkbook(wb)
    let written = 0
    for (const i of allowed) {
      r.autoFitColumn(i)
      written++
    }
    this.edit.pushUndoExternal({ kind: 'restore-wb', snapshot: snap })
    this.edit.markDirtyExternal()
    this.refreshContentSize()
    this.render()
    return written
  }
  /** 批量 autoFit 行高 (Phase B 2026-06-08). 同 autoFitColumns, 维度 = 'row'. */
  autoFitRows(target?: import('../edit/types').DimTarget): number {
    const sheet = this.sheet
    const r = this.renderer
    if (!sheet || !r) return 0
    const indices = target === undefined ? Array.from({ length: sheet.dimension.rows }, (_, i) => i) : normalizeDimTarget(target)
    const allowed = indices.filter((i) => i >= 0 && canEditDimension(sheet, 'row', i, this.editCfg))
    const denied = indices.filter((i) => i >= 0 && !canEditDimension(sheet, 'row', i, this.editCfg))
    if (denied.length) {
      this.hooks.onEditEvent('permission-denied', { reason: 'dimension', cells: [], dims: { axis: 'row', indices: denied }, message: `${denied.length} 行未覆盖白名单,autoFit 跳过` })
    }
    if (!allowed.length) return 0
    if (allowed.length === 1) {
      this.autoFitRow(allowed[0])
      return 1
    }
    const wb = this.workbook
    if (!wb) return 0
    this.edit.ensureBaseline()
    const snap = cloneWorkbook(wb)
    let written = 0
    for (const i of allowed) {
      r.autoFitRow(i)
      written++
    }
    this.edit.pushUndoExternal({ kind: 'restore-wb', snapshot: snap })
    this.edit.markDirtyExternal()
    this.refreshContentSize()
    this.render()
    return written
  }
  /**
   * 重置列宽到默认 (Phase B 2026-06-08) — 移除 sheet.columns Map 条目, 回落到 defaultColWidth.
   * 多 index 单次 undo. 返回成功条数.
   */
  resetColumnWidth(target: import('../edit/types').DimTarget): number {
    const sheet = this.sheet
    if (!sheet) return 0
    const indices = normalizeDimTarget(target)
    return this.edit.resetDimensions('col', indices, (i) => canEditDimension(sheet, 'col', i, this.editCfg))
  }
  /** 重置行高到默认. 同 resetColumnWidth, 维度 = 'row'. */
  resetRowHeight(target: import('../edit/types').DimTarget): number {
    const sheet = this.sheet
    if (!sheet) return 0
    const indices = normalizeDimTarget(target)
    return this.edit.resetDimensions('row', indices, (i) => canEditDimension(sheet, 'row', i, this.editCfg))
  }
  /** 公式引擎是否已就绪(recalc 开启 + 异步 warm 完成);未开重算恒 false。 */
  isRecalcReady(): boolean {
    return this.edit.isRecalcReady()
  }
  /** 当前是否有未保存修改(自加载/还原以来发生过编辑或 resize)。 */
  isDirty(): boolean {
    return this.edit.isDirty()
  }
  /** 放弃全部修改,还原到刚加载的原件;返回是否还原(无 baseline → false)。 */
  resetToOriginal(): boolean {
    return this.edit.resetToOriginal()
  }

  /** 单元格当前屏幕矩形(render-area 相对) */
  rectOf(row: number, col: number): { x: number; y: number; w: number; h: number } | null {
    const r = this.renderer
    return r ? r.screenRectOfCell(this.view, row, col) : null
  }
  /** 区域当前屏幕矩形(左上到右下并集) */
  rectOfRange(range: MergeRange): { x: number; y: number; w: number; h: number } | null {
    const r = this.renderer
    if (!r) return null
    const tl = r.screenRectOfCell(this.view, range.top, range.left)
    const br = r.screenRectOfCell(this.view, range.bottom, range.right)
    return { x: tl.x, y: tl.y, w: br.x + br.w - tl.x, h: br.y + br.h - tl.y }
  }

  dispose(): void {
    this.disposed = true
    if (this.rafId) cancelAnimationFrame(this.rafId)
    this.rafId = 0
    this.els.scroller.removeEventListener('paste', this.onPasteHandler)
    this.els.scroller.removeEventListener('touchstart', this.onTouchStartHandler)
    this.els.scroller.removeEventListener('touchmove', this.onTouchMoveHandler)
    this.els.scroller.removeEventListener('touchend', this.onTouchEndHandler)
    this.overlays.dispose()
    this.gridAccessibility.dispose()
    this.editorHost.dispose()
    this.menuHost.dispose()
    this.lightbox.dispose()
    this.attachmentDialog.dispose()
    this.printPreview.dispose()
    this.insertFnDialog.dispose()
    this.dvDialog.dispose()
    this.removeDupDialog.dispose()
    this.t2cDialog.dispose()
    this.protectSheetDialog.dispose()
    this.protectWbDialog.dispose()
    this.allowRangesDialog.dispose()
    this.taskPane.dispose()
    this.releaseFilterStates()
    this.filterPopupHost.dispose()
    this.findDialog.dispose()
    this.pivotDialog.dispose()
    this.pivotPanel.dispose()
    this.pasteConfigDialog.dispose()
    this.readonlyPrompt.dispose()
    this.validationPrompt.dispose()
    this.cfDialog.dispose()
    this.numFmtDialog.dispose()
    this.commentDialog.dispose()
    this.pageSetupDialog.dispose()
    this.backgroundDialog.dispose()
    this.seriesDialog.dispose()
    this.sortDialog.dispose()
    this.imageOversizeDialog.dispose()
    this.edit.disposeEngine()
  }

  /** 内容总尺寸变化 → 量 + 直接撑 spacer(滚动范围由它决定) */
  refreshContentSize(): void {
    const r = this.renderer
    if (!r) return
    this.contentW = r.contentWidth
    this.contentH = r.contentHeight
    this.els.spacer.style.width = this.contentW + 'px'
    this.els.spacer.style.height = this.contentH + 'px'
  }

  /**
   * 据当前滚动+视口算"虚拟范围"(滚到数据下方仍有空行/空列可滚动/选中/编辑)。
   * 只增不减(防 spacer 抖动)、封顶 Excel 上限。**不动 dimension/文件**;编辑虚拟格才靠 growDimension 变实。
   * 仅当范围真变化时重建 GridMetrics + 刷 spacer。
   */
  recomputeVirtualExtent(): void {
    const r = this.renderer
    if (!r) return
    const m = r.metrics
    // 视口可见内容底部/右缘落在哪行哪列,再各加一屏缓冲(滚到底时已经有下一屏空行)
    const bottomRow = m.rowAt(this.view.scrollY + this.view.height - m.colHeaderHeight) + 30
    const rightCol = m.colAt(this.view.scrollX + this.view.width - m.rowHeaderWidth) + 10
    const nextRows = Math.min(MAX_GRID_ROWS, Math.max(this.virtualRows, bottomRow))
    const nextCols = Math.min(MAX_GRID_COLS, Math.max(this.virtualCols, rightCol))
    if (nextRows === this.virtualRows && nextCols === this.virtualCols) return
    this.virtualRows = nextRows
    this.virtualCols = nextCols
    if (r.setVirtualExtent(nextRows, nextCols)) this.refreshContentSize()
  }

  /** 当前虚拟范围(含 dimension 兜底);供调试/e2e。 */
  getVirtualExtent(): { rows: number; cols: number } {
    const m = this.renderer?.metrics
    return { rows: m?.vRows ?? 0, cols: m?.vCols ?? 0 }
  }

  // ====================== 选区模型 ======================

  /** 当前选区(随 mode 解析为单元格/整行/整列范围,含合并单元格扩展) */
  getSelection(): MergeRange | null {
    const r = this.renderer
    const a = this.selAnchor
    const b = this.selActive
    if (!r || !a || !b) return null
    if (this.selMode === 'rows') {
      return { top: Math.min(a.row, b.row), bottom: Math.max(a.row, b.row), left: 0, right: r.metrics.cols - 1 }
    }
    if (this.selMode === 'cols') {
      return { left: Math.min(a.col, b.col), right: Math.max(a.col, b.col), top: 0, bottom: r.metrics.rows - 1 }
    }
    const ra = r.mergeAt(a.row, a.col) ?? cellRange(a)
    const rb = r.mergeAt(b.row, b.col) ?? cellRange(b)
    return {
      top: Math.min(ra.top, rb.top),
      left: Math.min(ra.left, rb.left),
      bottom: Math.max(ra.bottom, rb.bottom),
      right: Math.max(ra.right, rb.right),
    }
  }

  /** 活动单元格(选区的"焦点"角) */
  getActiveCell(): Cell | null {
    return this.selActive
  }

  /** 全部选区(不连续多选时含多个矩形;末个为当前活动区)。空选返 []。1.13.0 */
  getSelectionRanges(): MergeRange[] {
    const cur = this.getSelection()
    return cur ? [...this.selRanges, cur] : [...this.selRanges]
  }
  /** 是否处于不连续多区域选择(>1 个矩形)。 */
  hasMultiSelection(): boolean {
    return this.selRanges.length > 0
  }

  /** 选区统计(状态栏用):多选时跨所有区域聚合(count/sum/min/max/avg)。空返 null。1.13.0 */
  getSelectionStats(): { count: number; numCount: number; sum: number; avg: number; min: number; max: number } | null {
    const r = this.renderer
    const ranges = this.getSelectionRanges()
    if (!r || !ranges.length) return null
    if (ranges.length === 1) return r.selectionStats(ranges[0])
    let count = 0, numCount = 0, sum = 0, min = Infinity, max = -Infinity
    for (const rg of ranges) {
      const s = r.selectionStats(rg)
      count += s.count
      numCount += s.numCount
      sum += s.sum
      if (s.numCount) { min = Math.min(min, s.min); max = Math.max(max, s.max) }
    }
    return { count, numCount, sum, avg: numCount ? sum / numCount : 0, min: numCount ? min : 0, max: numCount ? max : 0 }
  }

  /**
   * 活动格(或指定格)在公式栏里**可编辑的字符串**:
   * 公式 → `=...`;数值 → 原始数字串(非格式化,避免编辑货币/千分位被当文本);布尔 → TRUE/FALSE;
   * 日期/字符串/富文本 → 显示文本。空格返 ''。供公式栏 / 命令式取活动格编辑值。
   */
  getCellEditString(row?: number, col?: number): string {
    const a = row != null && col != null ? { row, col } : this.selActive
    if (!a) return ''
    // 单一真相源:复用 CellSnapshot.editText(公式栏与内联编辑器同源,规则不再两处维护)。
    return this.edit.getCellSnapshot(a.row, a.col)?.editText ?? ''
  }

  /** 活动格此刻是否可经公式栏/命令式编辑(editable 开 + 该格非只读) */
  canEditActiveCell(): boolean {
    const a = this.selActive
    return !!(a && this.editCfg.editable && this.isCellEditable(a.row, a.col))
  }

  /**
   * 经公式栏提交活动格的值(value 同 editCell 的输入语义:`=`→公式、数字串→数字…)。
   * 仅在 editable + 该格可编辑时生效;move='down' 时提交后活动格下移(像 Excel 回车)。返回是否提交。
   */
  commitActiveCellValue(value: string, move?: 'down'): boolean {
    const a = this.selActive
    if (!a || !this.editCfg.editable || !this.isCellEditable(a.row, a.col)) return false
    // 若正有内嵌编辑器开着,先取消(避免双重提交打架)
    if (this.editorHost.isActive()) this.cancelEdit()
    // 仅当值真变化才入命令栈(避免把格式化显示文本当字符串回写、避免空提交污染 undo 栈)
    if (value !== this.getCellEditString(a.row, a.col) && !this.edit.editCell(a.row, a.col, value)) return false
    if (move === 'down' && this.renderer) {
      const nr = Math.min(a.row + 1, this.renderer.metrics.rows - 1)
      this.selectCell(nr, a.col) // selectCell 内含滚动到视图
    }
    return true
  }

  /** 清空选区 */
  clearSelection(): void {
    this.selAnchor = null
    this.selActive = null
    this.selMode = 'range'
    this.selRanges = []
    this.hooks.onSelectionChange()
  }

  /** 全选 */
  selectAll(): void {
    const r = this.renderer
    if (!r) return
    this.selMode = 'range'
    this.selRanges = []
    this.selAnchor = { row: 0, col: 0 }
    this.selActive = { row: r.metrics.rows - 1, col: r.metrics.cols - 1 }
    this.hooks.onSelectionChange()
  }

  /** 选中单个单元格并滚动到视图(查找定位用);range 模式,anchor=active */
  selectCell(row: number, col: number): void {
    this.selMode = 'range'
    this.selRanges = []
    this.selAnchor = { row, col }
    this.selActive = { row, col }
    this.scrollActiveIntoView()
    this.hooks.onSelectionChange()
    this.render()
  }

  /** 滚动到指定单元格;select=true 时同步选中目标格。 */
  scrollToCell(row: number, col: number, opts?: { select?: boolean }): boolean {
    const r = this.renderer
    if (!r) return false
    const targetRow = Math.max(0, Math.min(row, MAX_GRID_ROWS - 1))
    const targetCol = Math.max(0, Math.min(col, MAX_GRID_COLS - 1))
    if (targetRow >= r.metrics.vRows || targetCol >= r.metrics.vCols) {
      this.virtualRows = Math.max(this.virtualRows, targetRow + 1)
      this.virtualCols = Math.max(this.virtualCols, targetCol + 1)
      if (r.setVirtualExtent(this.virtualRows, this.virtualCols)) this.refreshContentSize()
    }
    const m = r.mergeAt(targetRow, targetCol)
    const target = m ? { row: m.top, col: m.left } : { row: targetRow, col: targetCol }
    if (opts?.select) {
      this.selectCell(target.row, target.col)
      return true
    }
    this.scrollCellIntoView(target)
    this.render()
    return true
  }

  /** 命令式设选区(anchor=左上, active=右下) */
  setSelectionRange(range: MergeRange): void {
    this.selMode = 'range'
    this.selRanges = []
    this.selAnchor = { row: range.top, col: range.left }
    this.selActive = { row: range.bottom, col: range.right }
    this.hooks.onSelectionChange()
    this.render()
  }

  private setCell(cell: Cell, extend: boolean): void {
    this.selMode = 'range'
    if (extend && this.selAnchor) this.selActive = cell
    else {
      this.selAnchor = cell
      this.selActive = cell
    }
    this.hooks.onSelectionChange()
  }
  private setRows(row: number, extend: boolean): void {
    this.selMode = 'rows'
    const c: Cell = { row, col: 0 }
    if (extend && this.selAnchor) this.selActive = c
    else {
      this.selAnchor = c
      this.selActive = c
    }
    this.hooks.onSelectionChange()
  }
  private setCols(col: number, extend: boolean): void {
    this.selMode = 'cols'
    const c: Cell = { row: 0, col }
    if (extend && this.selAnchor) this.selActive = c
    else {
      this.selAnchor = c
      this.selActive = c
    }
    this.hooks.onSelectionChange()
  }

  // ====================== 命中检测 ======================

  private localXY(e: MouseEvent): { x: number; y: number } | null {
    const rect = this.els.renderArea.getBoundingClientRect()
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }

  private hitRegion(e: MouseEvent): Hit {
    const r = this.renderer
    const p = this.localXY(e)
    if (!r || !p) return { region: 'none' }
    const hw = r.metrics.rowHeaderWidth
    const hh = r.metrics.colHeaderHeight
    if (p.x < hw && p.y < hh) return { region: 'corner' }
    if (p.x < hw) return { region: 'row', row: r.rowAtScreen(this.view, p.y) }
    if (p.y < hh) return { region: 'col', col: r.colAtScreen(this.view, p.x) }
    const cell = r.cellAtScreen(this.view, p.x, p.y)
    return cell ? { region: 'cell', row: cell.row, col: cell.col } : { region: 'none' }
  }

  private nearColBorder(x: number, y: number): { col: number } | null {
    const r = this.renderer
    if (!r || y >= r.metrics.colHeaderHeight) return null
    const col = r.colAtScreen(this.view, x)
    if (col < 0) return null
    const rect = r.screenRectOfCell(this.view, 0, col)
    if (Math.abs(x - (rect.x + rect.w)) <= 4) return { col }
    if (Math.abs(x - rect.x) <= 4 && col > 0) return { col: col - 1 }
    return null
  }
  private nearRowBorder(x: number, y: number): { row: number } | null {
    const r = this.renderer
    if (!r || x >= r.metrics.rowHeaderWidth) return null
    const row = r.rowAtScreen(this.view, y)
    if (row < 0) return null
    const rect = r.screenRectOfCell(this.view, row, 0)
    if (Math.abs(y - (rect.y + rect.h)) <= 4) return { row }
    if (Math.abs(y - rect.y) <= 4 && row > 0) return { row: row - 1 }
    return null
  }

  // ====================== 鼠标交互 ======================

  onMouseDown(e: MouseEvent): void {
    if (e.button !== 0) return
    this.clearFreezePreview() // 网格交互兜底清冻结预览(菜单 Esc 关等未触发 mouseleave 的情况)
    this.els.scroller.focus()
    const r = this.renderer
    const p = this.localXY(e)
    if (p && this.overlays.attachmentAt(p.x, p.y)) return
    // 自动筛选下拉按钮(优先于一切)
    if (r && p) {
      const fcol = r.filterButtonAt(this.view, p.x, p.y)
      if (fcol != null) {
        this.openFilterPopup(fcol)
        return
      }
      // 数据验证下拉(列表型):编辑模式 + 可编辑 → 弹可选值菜单,点选即填(undo 可回退)
      const dv = r.dataValidationButtonAt(this.view, p.x, p.y)
      if (dv && this.editCfg.editable && this.isCellEditable(dv.row, dv.col)) {
        this.openDataValidationPicker(dv, e)
        return
      }
    }
    // 透视表行分组折叠/展开按钮(功能开启时)
    if (r && p && this.editCfg.pivotTable) {
      const tg = r.pivotToggleAt(this.view, p.x, p.y)
      if (tg) {
        this.togglePivotGroup(tg.tableIdx, tg.key)
        return
      }
    }
    // 图片交互(editable):① 命中选中图的控制点 → resize;② 命中浮动图 → 选中 + move;③ 点空白 → 取消图片选中
    if (r && p && this.editCfg.editable && this.sheet) {
      const handle = this.imageHandleAt(p) // 先控制点/旋转柄(在图边缘,优先于图体)
      if (handle && this.selectedImageIdx >= 0) {
        const cropping = this.cropModeIdx === this.selectedImageIdx && handle !== 'rotate'
        this.dragMode = cropping ? 'image-crop' : handle === 'rotate' ? 'image-rotate' : 'image-resize'
        this.imageResizeDir = handle === 'rotate' ? null : handle
        this.imageDragIdx = this.selectedImageIdx
        this.imageDragStartRect = anchorRect(r.metrics, this.sheet.images[this.selectedImageIdx])
        this.imageDragStartMouse = { x: p.x, y: p.y }
        this.imageDragBefore = cloneImageAnchor(this.sheet.images[this.selectedImageIdx])
        const c = this.sheet.images[this.selectedImageIdx].crop
        this.imageCropStart = c ? { ...c } : { l: 0, t: 0, r: 0, b: 0 }
        this.edit.ensureBaseline()
        return
      }
      if (this.cropModeIdx >= 0) { this.exitImageCrop() } // 裁剪模式下点空白 → 确认退出裁剪
      const imgIdx = this.imageHitAt(p)
      if (imgIdx >= 0) {
        this.dragMode = 'image'
        this.imageDragIdx = imgIdx
        this.imageDragStartRect = anchorRect(r.metrics, this.sheet.images[imgIdx])
        this.imageDragStartMouse = { x: p.x, y: p.y }
        this.imageDragBefore = cloneImageAnchor(this.sheet.images[imgIdx])
        this.selectImage(imgIdx) // 选中 → 显示选框 + 控制点
        this.render()
        this.edit.ensureBaseline()
        return
      }
      if (this.selectedImageIdx >= 0) { this.selectImage(-1); this.render() } // 点空白取消选中(继续走单元格选区)
    }
    // 自动填充柄(1.10.0):命中选区右下角小方块 → 进入 fill 拖拽(优先于选择/resize)
    if (r && p && this.editCfg.editable && this.selActive && r.fillHandleAt(this.view, p.x, p.y)) {
      this.dragMode = 'fill'
      this.fillBase = this.getSelection()
      this.fillRange = this.fillBase
      this.dragMoved = false
      this.dragStartXY = p
      return
    }
    // 表头边界拖拽改宽高(优先于选择)
    if (r && p) {
      if (p.y < r.metrics.colHeaderHeight) {
        const b = this.nearColBorder(p.x, p.y)
        if (b) {
          this.dragMode = 'resize-col'
          this.resizeTarget = b.col
          this.resizeStartPos = p.x
          this.resizeStartSize = r.metrics.colWidth(b.col)
          this.beginResizeRecord('col', b.col)
          return
        }
      } else if (p.x < r.metrics.rowHeaderWidth) {
        const b = this.nearRowBorder(p.x, p.y)
        if (b) {
          this.dragMode = 'resize-row'
          this.resizeTarget = b.row
          this.resizeStartPos = p.y
          this.resizeStartSize = r.metrics.rowHeight(b.row)
          this.beginResizeRecord('row', b.row)
          return
        }
      }
    }
    const hit = this.hitRegion(e)
    this.dragMoved = false
    this.dragStartXY = this.localXY(e)
    // 不连续多选(1.13.0):Ctrl/⌘ + 点击 行头/列头/格 → 把当前选区收进多选集,再起新区;非 Ctrl → 清多选
    const ctrlAdd = (e.ctrlKey || e.metaKey) && !e.shiftKey
    if (hit.region === 'row' || hit.region === 'col' || hit.region === 'cell') {
      if (ctrlAdd) {
        const cur = this.getSelection()
        if (cur) this.selRanges.push(cur)
      } else {
        this.selRanges = []
      }
    } else {
      this.selRanges = []
    }
    if (hit.region === 'corner') {
      this.selectAll()
      this.dragMode = 'none'
    } else if (hit.region === 'row') {
      this.dragMode = 'row'
      this.setRows(hit.row, e.shiftKey)
    } else if (hit.region === 'col') {
      this.dragMode = 'col'
      this.setCols(hit.col, e.shiftKey)
    } else if (hit.region === 'cell') {
      this.dragMode = 'cell'
      this.setCell({ row: hit.row, col: hit.col }, e.shiftKey)
    } else {
      this.dragMode = 'none'
    }
    this.render()
  }

  onMouseMove(e: MouseEvent): void {
    if (this.dragMode !== 'none') {
      const r = this.renderer
      const p = this.localXY(e)
      if (!r || !p) return
      // 死区:移动超过 3px 才算"拖动"(避免单击时的微抖被当拖拽 → 误吞单击放大/单击语义)
      if (!this.dragStartXY || Math.abs(p.x - this.dragStartXY.x) > 3 || Math.abs(p.y - this.dragStartXY.y) > 3) {
        this.dragMoved = true
      }
      if (this.dragMode === 'image' && this.imageDragStartRect && this.sheet) {
        const dx = p.x - this.imageDragStartMouse.x
        const dy = p.y - this.imageDragStartMouse.y
        setImageRect(
          this.sheet,
          this.imageDragIdx,
          {
            left: this.imageDragStartRect.left + dx,
            top: this.imageDragStartRect.top + dy,
            width: this.imageDragStartRect.width,
            height: this.imageDragStartRect.height,
          },
          this.view.zoom,
        )
        this.render() // 重定位叠加层(图片 el 按 index 重读锚点)
        return
      }
      if (this.dragMode === 'image-rotate' && this.imageDragStartRect && this.sheet) {
        const s = this.imageDragStartRect
        const cx = r.metrics.rowHeaderWidth + s.left + s.width / 2 - this.view.scrollX
        const cy = r.metrics.colHeaderHeight + s.top + s.height / 2 - this.view.scrollY
        // 柄在正上方 = 0°;鼠标绕中心的角度 + 90° 即旋转角
        let deg = Math.round((Math.atan2(p.y - cy, p.x - cx) * 180) / Math.PI + 90)
        deg = ((deg % 360) + 360) % 360
        this.sheet.images[this.imageDragIdx].rotation = deg
        this.render()
        return
      }
      if (this.dragMode === 'image-crop' && this.imageDragStartRect && this.imageResizeDir && this.imageCropStart && this.sheet) {
        const s = this.imageDragStartRect
        const dir = this.imageResizeDir
        const c0 = this.imageCropStart
        const dx = p.x - this.imageDragStartMouse.x
        const dy = p.y - this.imageDragStartMouse.y
        const clamp = (v: number, max: number) => Math.max(0, Math.min(max, v))
        const c = { ...c0 }
        // 控制点向内拖 → 对应边裁剪比例增大(可见区至少留 10%)
        if (dir.includes('e')) c.r = clamp(c0.r - dx / s.width, 0.9 - c0.l)
        if (dir.includes('w')) c.l = clamp(c0.l + dx / s.width, 0.9 - c0.r)
        if (dir.includes('s')) c.b = clamp(c0.b - dy / s.height, 0.9 - c0.t)
        if (dir.includes('n')) c.t = clamp(c0.t + dy / s.height, 0.9 - c0.b)
        this.sheet.images[this.imageDragIdx].crop = c.l || c.t || c.r || c.b ? c : undefined
        this.render()
        return
      }
      if (this.dragMode === 'image-resize' && this.imageDragStartRect && this.imageResizeDir && this.sheet) {
        const s = this.imageDragStartRect
        const dir = this.imageResizeDir
        // 图旋转时:把屏幕位移反旋转到图局部坐标系,resize 手感才自然
        const rad = ((this.sheet.images[this.imageDragIdx].rotation || 0) * Math.PI) / 180
        const ddx = p.x - this.imageDragStartMouse.x
        const ddy = p.y - this.imageDragStartMouse.y
        const cos = Math.cos(-rad), sin = Math.sin(-rad)
        const dx = ddx * cos - ddy * sin
        const dy = ddx * sin + ddy * cos
        const MIN = 12
        let left = s.left, top = s.top, width = s.width, height = s.height
        if (dir.includes('e')) width = s.width + dx // 右边动
        if (dir.includes('s')) height = s.height + dy // 下边动
        if (dir.includes('w')) { width = s.width - dx; left = s.left + dx } // 左边动(锚右)
        if (dir.includes('n')) { height = s.height - dy; top = s.top + dy } // 上边动(锚下)
        if (width < MIN) { if (dir.includes('w')) left = s.left + s.width - MIN; width = MIN } // 防翻转
        if (height < MIN) { if (dir.includes('n')) top = s.top + s.height - MIN; height = MIN }
        setImageRect(this.sheet, this.imageDragIdx, { left, top, width, height }, this.view.zoom)
        this.render()
        return
      }
      if (this.dragMode === 'resize-col') {
        this.setColWidthPx(this.resizeTarget, this.resizeStartSize + (p.x - this.resizeStartPos))
        return
      }
      if (this.dragMode === 'resize-row') {
        this.setRowHeightPx(this.resizeTarget, this.resizeStartSize + (p.y - this.resizeStartPos))
        return
      }
      if (this.dragMode === 'fill') {
        this.updateFillPreview(p)
        return
      }
      if (this.dragMode === 'cell') {
        const cell = r.cellAtScreen(this.view, p.x, p.y)
        if (cell) {
          this.selActive = cell
          this.hooks.onSelectionChange()
          this.scheduleRender()
        }
      } else if (this.dragMode === 'row') {
        const row = r.rowAtScreen(this.view, p.y)
        if (row >= 0) {
          this.selActive = { row, col: 0 }
          this.hooks.onSelectionChange()
          this.scheduleRender()
        }
      } else {
        const col = r.colAtScreen(this.view, p.x)
        if (col >= 0) {
          this.selActive = { row: 0, col }
          this.hooks.onSelectionChange()
          this.scheduleRender()
        }
      }
      return
    }
    this.updateHover(e)
  }

  onMouseUp(e: MouseEvent): void {
    if (this.dragMode === 'cell' && !this.dragMoved) {
      const hit = this.hitRegion(e)
      const r = this.renderer
      if (hit.region === 'cell' && r) {
        this.hooks.onCellClick(hit.row, hit.col, r.cellText(hit.row, hit.col))
        const link = r.cellHyperlink(hit.row, hit.col)
        if (link) this.hooks.onHyperlink(link, { row: hit.row, col: hit.col })
        // 单击图片仅选中(对齐 WPS/Excel):放大原图统一走**双击**(onDblClick,只读+可编辑两种模式一致),
        // 或右键「查看大图」。此前"只读模式单击即放大"与双击放大冲突(单击先开灯箱、双击第二下点到背景又关掉),
        // 且非 WPS 行为,故移除;单一入口=双击,不再有竞态。
      }
    } else if (this.dragMode === 'resize-col') {
      this.endResizeRecord('col', this.resizeTarget)
    } else if (this.dragMode === 'resize-row') {
      this.endResizeRecord('row', this.resizeTarget)
    } else if (this.dragMode === 'image' || this.dragMode === 'image-resize' || this.dragMode === 'image-rotate' || this.dragMode === 'image-crop') {
      if (this.dragMoved && this.imageDragBefore && this.sheet) {
        const after = cloneImageAnchor(this.sheet.images[this.imageDragIdx])
        this.edit.recordImageEdit(this.imageDragIdx, this.imageDragBefore, after)
      }
      this.imageDragBefore = null
      this.imageDragStartRect = null
      this.imageDragIdx = -1
      this.imageResizeDir = null
      this.imageCropStart = null
    } else if (this.dragMode === 'fill') {
      this.applyFill(e.ctrlKey || e.metaKey) // Ctrl/⌘ 翻转 复制↔序列(对齐 Excel)
      this.renderer?.setFillPreview(null)
      this.fillBase = null
      this.fillRange = null
      this.render()
    }
    // 格式刷:选区(点/拖)完成后刷上采样样式(1.12.0)
    if (this.painterStyle && (this.dragMode === 'cell' || this.dragMode === 'row' || this.dragMode === 'col')) {
      this.applyFormatPainterIfArmed()
    }
    this.dragMode = 'none'
  }

  // ===== 自动填充(1.10.0)=====
  /** 拖拽填充柄时:按鼠标位置算目标范围(主轴 = 偏移更大的方向),设预览。 */
  private updateFillPreview(p: { x: number; y: number }): void {
    const r = this.renderer
    const base = this.fillBase
    if (!r || !base) return
    const cell = r.cellAtScreen(this.view, p.x, p.y)
    if (!cell) return
    const down = cell.row - base.bottom
    const up = base.top - cell.row
    const right = cell.col - base.right
    const left = base.left - cell.col
    const vExt = Math.max(down, up, 0)
    const hExt = Math.max(right, left, 0)
    if (vExt === 0 && hExt === 0) { this.fillRange = base; this.fillDir = 'down'; r.setFillPreview(null); this.scheduleRender(); return }
    if (vExt >= hExt) {
      if (down >= up) { this.fillDir = 'down'; this.fillRange = { top: base.top, left: base.left, bottom: cell.row, right: base.right } }
      else { this.fillDir = 'up'; this.fillRange = { top: cell.row, left: base.left, bottom: base.bottom, right: base.right } }
    } else {
      if (right >= left) { this.fillDir = 'right'; this.fillRange = { top: base.top, left: base.left, bottom: base.bottom, right: cell.col } }
      else { this.fillDir = 'left'; this.fillRange = { top: base.top, left: cell.col, bottom: base.bottom, right: base.right } }
    }
    r.setFillPreview(this.fillRange)
    this.scheduleRender()
  }

  /** 松手:用源选区接续序列填进新增格(整体单次撤销),并把选区扩到合并范围。ctrl 翻转复制↔序列。 */
  private applyFill(ctrl = false): void {
    const base = this.fillBase
    const fill = this.fillRange
    const sheet = this.sheet
    if (!base || !fill || !sheet) return
    const read = (row: number, col: number) => getCellValue(sheet, row, col)
    const vertical = this.fillDir === 'down' || this.fillDir === 'up'
    const down = this.fillDir === 'down', right = this.fillDir === 'right'
    const cells: { row: number; col: number; value: CellValue }[] = []
    if (vertical) {
      const count = down ? fill.bottom - base.bottom : base.top - fill.top
      if (count <= 0) return
      for (let col = base.left; col <= base.right; col++) {
        const srcRows: number[] = []
        for (let row = base.top; row <= base.bottom; row++) srcRows.push(row)
        const source = (down ? srcRows : srcRows.slice().reverse()).map((row) => read(row, col))
        const series = computeFillSeries(source, count, ctrl)
        for (let i = 0; i < count; i++) {
          const row = down ? base.bottom + 1 + i : base.top - 1 - i
          cells.push({ row, col, value: series[i] })
        }
      }
    } else {
      const count = right ? fill.right - base.right : base.left - fill.left
      if (count <= 0) return
      for (let row = base.top; row <= base.bottom; row++) {
        const srcCols: number[] = []
        for (let col = base.left; col <= base.right; col++) srcCols.push(col)
        const source = (right ? srcCols : srcCols.slice().reverse()).map((col) => read(row, col))
        const series = computeFillSeries(source, count, ctrl)
        for (let i = 0; i < count; i++) {
          const col = right ? base.right + 1 + i : base.left - 1 - i
          cells.push({ row, col, value: series[i] })
        }
      }
    }
    if (!cells.length) return
    if (this.edit.setCellsBatch(cells)) {
      this.setSelectionRange(fill) // 选区扩到填充后的整片
    }
  }

  /** 命中最上层浮动图(editable;p 为 render-area 坐标含表头);返回 index 或 -1。 */
  private imageHitAt(p: { x: number; y: number }): number {
    const r = this.renderer
    const s = this.sheet
    if (!r || !s) return -1
    const hw = r.metrics.rowHeaderWidth
    const hh = r.metrics.colHeaderHeight
    if (p.x < hw || p.y < hh) return -1 // 表头区不算
    for (let i = s.images.length - 1; i >= 0; i--) {
      const rect = anchorRect(r.metrics, s.images[i])
      const x = hw + rect.left - this.view.scrollX
      const y = hh + rect.top - this.view.scrollY
      if (p.x >= x && p.x <= x + rect.width && p.y >= y && p.y <= y + rect.height) return i
    }
    return -1
  }
  /**
   * 命中选中浮动图的 8 控制点 / 旋转柄;无则 null。坐标全 CSS 像素(localXY + metrics),DPR 安全。
   * 图旋转时:把鼠标点绕图中心**反旋转**回图局部坐标系再按基础矩形命中(控制点跟图一起转)。
   */
  private imageHandleAt(p: { x: number; y: number }): ImageHandleDir | 'rotate' | null {
    const r = this.renderer
    const img = this.selectedImageIdx >= 0 ? this.sheet?.images[this.selectedImageIdx] : null
    if (!r || !img) return null
    const rect = anchorRect(r.metrics, img)
    const x = r.metrics.rowHeaderWidth + rect.left - this.view.scrollX
    const y = r.metrics.colHeaderHeight + rect.top - this.view.scrollY
    const w = rect.width, h = rect.height
    const cx = x + w / 2, cy = y + h / 2
    // 反旋转鼠标点到图局部坐标系
    const rad = ((img.rotation || 0) * Math.PI) / 180
    const dx = p.x - cx, dy = p.y - cy
    const cos = Math.cos(-rad), sin = Math.sin(-rad)
    const lx = cx + dx * cos - dy * sin
    const ly = cy + dx * sin + dy * cos
    const R = 7
    // 旋转柄(顶边中点上方 26px)
    if (Math.abs(lx - cx) <= 8 && Math.abs(ly - (y - 26)) <= 8) return 'rotate'
    const pts: Record<ImageHandleDir, [number, number]> = {
      nw: [x, y], n: [x + w / 2, y], ne: [x + w, y], e: [x + w, y + h / 2],
      se: [x + w, y + h], s: [x + w / 2, y + h], sw: [x, y + h], w: [x, y + h / 2],
    }
    for (const dir of IMAGE_HANDLE_DIRS) {
      const [hx, hy] = pts[dir]
      if (Math.abs(lx - hx) <= R && Math.abs(ly - hy) <= R) return dir
    }
    return null
  }
  /** 设选中浮动图并刷新选框(-1 清)。 */
  private selectImage(idx: number): void {
    if (this.selectedImageIdx === idx) return
    if (this.cropModeIdx >= 0 && this.cropModeIdx !== idx) this.cropModeIdx = -1 // 换选/取消 → 退裁剪
    this.selectedImageIdx = idx
    this.overlays.setSelectedImage(idx)
  }

  // ---- resize → 命令栈记账(仅 editable;E3.5) ----
  /** 拖拽起始:editable 时捕获 baseline + 起始维度信息(供 undo / dim-change)。 */
  private beginResizeRecord(axis: 'col' | 'row', index: number): void {
    if (!this.editCfg.editable || !this.sheet) return
    this.edit.ensureBaseline()
    if (axis === 'col') {
      const info = this.sheet.columns.get(index)
      this.resizeStartInfo = info ? { ...info } : null
      this.resizeStartModelSize = info?.width ?? this.sheet.defaultColWidth
    } else {
      const info = this.sheet.rows.get(index)
      this.resizeStartInfo = info ? { ...info } : null
      this.resizeStartModelSize = info?.height ?? this.sheet.defaultRowHeight
    }
  }
  /** 拖拽结束:模型已被 renderer 改完,补登一条 undo 项 + 发 dim-change。 */
  private endResizeRecord(axis: 'col' | 'row', index: number): void {
    if (!this.editCfg.editable || !this.sheet) return
    const after =
      axis === 'col'
        ? (this.sheet.columns.get(index)?.width ?? this.sheet.defaultColWidth)
        : (this.sheet.rows.get(index)?.height ?? this.sheet.defaultRowHeight)
    this.edit.recordDimEdit(axis, index, this.resizeStartInfo, this.resizeStartModelSize, after)
    this.resizeStartInfo = null
  }

  onMouseLeave(): void {
    this.hooks.onTooltip(null)
  }

  /** 右键上下文菜单(G3;仅 editable;只读用浏览器默认菜单)。壳把 contextmenu 事件转给它。 */
  /**
   * 右键事件入口(Plan C 全面开放):
   *  1. 算 ctx(选区 + 单/多格 + 活动格);右键不在当前选区 → 先选中(仿 Excel)
   *  2. 算内置 items(`buildBuiltinContextMenuItems`,editable 时才有,否则空)
   *  3. 跑用户 `setContextMenuTransform` 回调(可加/减/重排)
   *  4. 触发 `onContextMenuBefore` 钩子(可 preventDefault)
   *  5. 没被 prevent + items 非空 → 弹内置浮层;无论是否弹,都触发 `onContextMenuShow`(让用户也能自渲染)
   */
  onContextMenu(e: MouseEvent): void {
    // 浮动图右键(editable):命中浮动图 → 弹图片菜单(嵌入/预览/重置大小/删除),优先于单元格菜单
    const pImg = this.editCfg.editable ? this.localXY(e) : null
    const imgIdx = pImg ? this.imageHitAt(pImg) : -1
    if (imgIdx >= 0) {
      const items = this.buildImageContextMenuItems(imgIdx)
      if (items.length) { e.preventDefault(); this.menuHost.show(e.clientX, e.clientY, items) }
      return
    }
    const ctx = this.buildContextMenuCtx(e)
    if (!ctx) return
    let items = this.buildBuiltinContextMenuItems(ctx) // 只读模式也给(只含复制等不改数据的项),编辑模式给全套
    if (this.ctxMenuTransform) {
      const next = this.ctxMenuTransform(ctx, items)
      if (Array.isArray(next)) items = next
    }
    let prevented = false
    const preventDefault = () => { prevented = true }
    this.hooks.onContextMenuBefore?.({ event: e, ctx, items, preventDefault })
    if (prevented) {
      e.preventDefault()
      this.hooks.onContextMenuShow?.({ x: e.clientX, y: e.clientY, ctx, items })
      return
    }
    if (items.length) {
      e.preventDefault()
      this.menuHost.show(e.clientX, e.clientY, items)
    }
    this.hooks.onContextMenuShow?.({ x: e.clientX, y: e.clientY, ctx, items })
  }

  /** 算右键 ctx:命中格 + 选区调整;非内容区 / 无 renderer 返 null */
  private buildContextMenuCtx(e: MouseEvent): ContextMenuCtx | null {
    const r = this.renderer
    const p = this.localXY(e)
    if (!r || !p) return null
    const hit = r.cellAtScreen(this.view, p.x, p.y)
    let sel = this.getSelection()
    if (hit && (!sel || hit.row < sel.top || hit.row > sel.bottom || hit.col < sel.left || hit.col > sel.right)) {
      this.selectCell(hit.row, hit.col)
      this.render()
      sel = this.getSelection()
    }
    if (!sel || !this.sheet || !this.workbook) return null
    const range = { ...sel }
    const single = range.top === range.bottom && range.left === range.right
    return {
      range,
      single,
      activeCell: { row: range.top, col: range.left },
      sheet: this.sheet,
      workbook: this.workbook,
      editable: !!this.editCfg.editable,
    }
  }

  /** 内置右键菜单项(独立提取,便于 transform 回调拿到再二次加工)。
   *  只读模式:只返回**不改数据**的项(复制) —— 复制不修改数据源,只读也该能用;编辑模式给全套。 */
  buildBuiltinContextMenuItems(ctx: ContextMenuCtx): MenuItem[] {
    const range = ctx.range
    // 复制不改数据 → 任何模式都给
    const copyItem: MenuItem = { label: '复制', action: () => void this.copySelection() }
    if (!ctx.editable) return [copyItem]
    const rows = range.bottom - range.top + 1
    const cols = range.right - range.left + 1
    const single = ctx.single
    // Phase A 补漏 (2026-06-08): 各菜单项 disabled 反映 editable 闸门 (UX 跟权限一致)
    // anyEditable: 区域内至少 1 格可编辑 (粘贴/清除/换行/换需要)
    // allEditable: 区域内全部可编辑 (合并/拆分需要 — 否则 emit permission-denied 拒绝)
    let anyEditable = false
    let allEditable = true
    for (let r = range.top; r <= range.bottom; r++) {
      for (let c = range.left; c <= range.right; c++) {
        if (this.isCellEditable(r, c)) anyEditable = true
        else allEditable = false
      }
    }
    const items: MenuItem[] = [
      copyItem,
      { label: '粘贴', disabled: !anyEditable, action: () => void this.pasteFromClipboard() },
      {
        label: '选择性粘贴',
        disabled: !anyEditable,
        children: [
          { label: '覆盖格式(贴近源)', action: () => void this.pasteFromClipboard(DEFAULT_PASTE_BEHAVIOR) },
          { label: '保留原样式(仅值)', action: () => void this.pasteFromClipboard(PASTE_PRESET_VALUES_ONLY) },
        ],
      },
      { separator: true },
      { label: `在上方插入 ${rows} 行`, action: () => this.insertRows(range.top, rows) },
      { label: `在左侧插入 ${cols} 列`, action: () => this.insertCols(range.left, cols) },
      { label: `删除 ${rows} 行`, disabled: !allEditable, action: () => this.deleteRows(range.top, rows) },
      { label: `删除 ${cols} 列`, disabled: !allEditable, action: () => this.deleteCols(range.left, cols) },
      { separator: true },
      { label: '合并单元格', disabled: single || !allEditable, action: () => this.mergeCells(range) },
      { label: '拆分单元格', disabled: !allEditable, action: () => this.unmergeCells(range) },
      {
        label: (this.getSelectionWrapState() === 'all' ? '✓ ' : '') + '自动换行',
        disabled: !anyEditable,
        action: () => this.toggleWrapTextOnSelection(),
      },
      { separator: true },
      { label: '清除内容', disabled: !anyEditable, action: () => this.clearRange(range) },
    ]
    // 批注(单格;1.11.0)
    if (single) {
      const hasComment = !!this.getCellComment(range.top, range.left)
      items.push({ separator: true })
      items.push({ label: hasComment ? '编辑批注' : '插入批注', disabled: !anyEditable, action: () => this.openCommentEditor(range.top, range.left) })
      if (hasComment) items.push({ label: '删除批注', action: () => this.setCellComment(range.top, range.left, '') })
    }
    // 选区批量(多格)— 浮动图批量嵌入 / 嵌入图批量浮动化
    if (!single) {
      const imgs = ctx.sheet.images ?? []
      const floatsInRange = imgs.reduce((n, _, i) => {
        const a = this.imageCellOf(i)
        return n + (!!a && a.row >= range.top && a.row <= range.bottom && a.col >= range.left && a.col <= range.right ? 1 : 0)
      }, 0)
      let dispCount = 0
      for (let r = range.top; r <= range.bottom; r++) {
        for (let c = range.left; c <= range.right; c++) {
          if (ctx.sheet.cells.get(cellKey(r, c))?.dispImgId) dispCount++
        }
      }
      if (floatsInRange > 0 || dispCount > 0) {
        const rangeItems: MenuItem[] = []
        if (floatsInRange > 0) rangeItems.push({ label: `选区浮动图全部嵌入(${floatsInRange} 张)`, action: () => this.convertImagesInRangeToCell(range) })
        if (dispCount > 0) rangeItems.push({ label: `选区内嵌图全部浮动化(${dispCount} 张)`, action: () => this.convertCellImagesInRangeToFloat(range) })
        items.push({ separator: true }, ...rangeItems)
      }
    }
    // WPS 单元格内嵌图(DISPIMG)⇄ 浮动图互转(单格时才有意义)
    if (single) {
      const r = range.top
      const c = range.left
      const activeCell = ctx.sheet.cells.get(cellKey(r, c))
      const imgs = ctx.sheet.images ?? []
      const convertItems: MenuItem[] = []
      if (activeCell?.dispImgId) {
        const ci = this.getCellImageAt(r, c)
        if (this.lightboxEnabled && ci?.src) {
          convertItems.push({
            label: '查看大图 / 下载原图',
            action: () => this.openImageLightbox(ci.src, `${ci.id}.${ci.mime?.split('/')[1] || 'png'}`, ci.mime),
          })
        }
        convertItems.push({ label: '内嵌图转为浮动图', action: () => this.convertCellImageToFloat(r, c) })
      }
      if (imgs.length) {
        const hereIdx = imgs.findIndex((_, i) => {
          const a = this.imageCellOf(i)
          return !!a && a.row === r && a.col === c
        })
        if (hereIdx >= 0) convertItems.push({ label: '将此处浮动图嵌入单元格', action: () => this.convertImageToCellAuto(hereIdx) })
        const inCol = imgs.reduce((n, _, i) => n + (this.imageCellOf(i)?.col === c ? 1 : 0), 0)
        if (inCol > 0) convertItems.push({ label: `整列浮动图嵌入单元格(${inCol} 张)`, action: () => this.convertAllImagesToCells(c) })
        convertItems.push({ label: `整表浮动图嵌入单元格(${imgs.length} 张)`, action: () => this.convertAllImagesToCells() })
      }
      if (convertItems.length) items.push({ separator: true }, ...convertItems)
    }
    return items
  }

  /** 设置用户 transform 回调(`(ctx, items) => MenuItem[] | undefined`);壳侧调用 */
  setContextMenuTransform(fn: ContextMenuTransform | null | undefined): void {
    this.ctxMenuTransform = fn ?? null
  }
  /** 程序化打开菜单(键盘 Shift+F10 / 自定义触发);items 不给则按当前选区算内置 */
  openContextMenu(x: number, y: number, items?: MenuItem[]): void {
    if (items && items.length) {
      this.menuHost.show(x, y, items)
      return
    }
    const sel = this.getSelection()
    if (!sel || !this.sheet || !this.workbook) return
    const ctx: ContextMenuCtx = {
      range: { ...sel },
      single: sel.top === sel.bottom && sel.left === sel.right,
      activeCell: { row: sel.top, col: sel.left },
      sheet: this.sheet,
      workbook: this.workbook,
      editable: !!this.editCfg.editable,
    }
    let it = this.editCfg.editable ? this.buildBuiltinContextMenuItems(ctx) : []
    if (this.ctxMenuTransform) {
      const next = this.ctxMenuTransform(ctx, it)
      if (Array.isArray(next)) it = next
    }
    if (it.length) this.menuHost.show(x, y, it)
  }
  /** 关闭当前菜单(无打开则 no-op) */
  closeContextMenu(): void {
    this.menuHost.close()
  }

  private updateHover(e: MouseEvent): void {
    const r = this.renderer
    const sc = this.els.scroller
    const p = this.localXY(e)
    if (!r || !p) {
      this.hooks.onTooltip(null)
      return
    }
    const attachment = this.overlays.attachmentAt(p.x, p.y)
    if (attachment) {
      sc.style.cursor = 'pointer'
      this.hooks.onTooltip({ text: attachment.fileName, x: p.x + 14, y: p.y + 18, kind: 'overflow' })
      return
    }
    // 格式刷待刷 → copy 光标(1.12.0,优先于填充柄/选区)
    if (this.painterStyle) {
      sc.style.cursor = 'copy'
      this.hooks.onTooltip(null)
      return
    }
    // 自动填充柄 → 十字光标(1.10.0)
    if (this.editCfg.editable && this.selActive && r.fillHandleAt(this.view, p.x, p.y)) {
      sc.style.cursor = 'crosshair'
      this.hooks.onTooltip(null)
      return
    }
    // 表头边界 → 改宽高光标
    if (p.y < r.metrics.colHeaderHeight && this.nearColBorder(p.x, p.y)) {
      sc.style.cursor = 'col-resize'
      this.hooks.onTooltip(null)
      return
    }
    if (p.x < r.metrics.rowHeaderWidth && this.nearRowBorder(p.x, p.y)) {
      sc.style.cursor = 'row-resize'
      this.hooks.onTooltip(null)
      return
    }
    const cell = r.cellAtScreen(this.view, p.x, p.y)
    if (!cell) {
      this.hooks.onTooltip(null)
      sc.style.cursor = ''
      return
    }
    // Phase C 2026-06-08: editable=true 但该格只读 → not-allowed; 否则按超链接/默认
    if (this.editCfg.editable && !this.isCellEditable(cell.row, cell.col)) {
      sc.style.cursor = r.cellHyperlink(cell.row, cell.col) ? 'pointer' : 'not-allowed'
    } else {
      sc.style.cursor = r.cellHyperlink(cell.row, cell.col) ? 'pointer' : 'cell'
    }
    const tx = p.x + 14
    const ty = p.y + 18
    const comment = r.commentAt(cell.row, cell.col)
    if (comment) {
      this.hooks.onTooltip({ text: comment, x: tx, y: ty, kind: 'comment' })
      return
    }
    const full = r.overflowTextAt(cell.row, cell.col)
    this.hooks.onTooltip(full ? { text: full, x: tx, y: ty, kind: 'overflow' } : null)
  }

  onDblClick(e: MouseEvent): void {
    const r = this.renderer
    const p = this.localXY(e)
    if (!r || !p) return
    const attachment = this.overlays.attachmentAt(p.x, p.y)
    if (attachment) {
      this.hooks.onTooltip(null)
      this.attachmentDialog.open(attachment)
      return
    }
    const colHit = this.nearColBorder(p.x, p.y)
    const rowHit = colHit ? null : this.nearRowBorder(p.x, p.y)
    if (colHit) {
      this.autoFitColumn(colHit.col)
    } else if (rowHit) {
      this.autoFitRow(rowHit.row)
    } else {
      const cell = r.cellAtScreen(this.view, p.x, p.y)
      if (!cell) return
      // 双击图片 → 全屏看原图(对齐 WPS)。**只读 / 可编辑两种模式都生效**;图不进文本编辑。
      // 浮动图盖在格上优先命中,其次单元格内嵌图(DISPIMG)。lightbox 关闭时回落到编辑/事件路径。
      if (this.lightboxEnabled) {
        const imgIdx = this.imageHitAt(p)
        if (imgIdx >= 0) {
          const img = this.sheet?.images[imgIdx]
          if (img?.src) { this.openImageLightbox(img.src, `image-${imgIdx + 1}.${img.mime?.split('/')[1] || 'png'}`, img.mime); return }
        }
        const ci = this.getCellImageAt(cell.row, cell.col)
        if (ci?.src) { this.openImageLightbox(ci.src, `${ci.id}.${ci.mime?.split('/')[1] || 'png'}`, ci.mime); return }
      }
      // 可编辑 → 双击进入编辑;否则发双击事件(向后兼容)
      if (this.editCfg.editable && this.isCellEditable(cell.row, cell.col)) this.beginEdit(cell.row, cell.col)
      else this.hooks.onCellDblClick(cell.row, cell.col, r.cellText(cell.row, cell.col))
    }
  }

  // ====================== 键盘交互 ======================

  private pageRows(): number {
    const r = this.renderer
    if (!r) return 10
    return Math.max(1, Math.floor((this.view.height - r.metrics.colHeaderHeight) / r.defaultRowPx) - 1)
  }

  onKeyDown(e: KeyboardEvent): void {
    if (this.renderer && !this.selActive && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
      this.selectCell(0, 0)
      e.preventDefault()
      return
    }
    // Esc 退出格式刷(1.12.0)
    if (e.key === 'Escape' && this.painterStyle) {
      this.cancelFormatPainter()
      e.preventDefault()
      return
    }
    // 选中浮动图时:Esc(裁剪中→退裁剪,否则取消选中);Delete/Backspace 删除图片(优先于清单元格内容)
    if (this.selectedImageIdx >= 0 && this.editCfg.editable && !this.isEditing()) {
      if (e.key === 'Escape') {
        if (this.cropModeIdx >= 0) this.exitImageCrop()
        else { this.selectImage(-1); this.render() }
        e.preventDefault(); return
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        const idx = this.selectedImageIdx
        this.selectImage(-1)
        this.removeImage(idx)
        this.render()
        e.preventDefault()
        return
      }
    }
    // 编辑模式下的 撤销/重做(Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y)
    if (this.editCfg.editable && (e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z')) {
      if (e.shiftKey) this.edit.redo()
      else this.edit.undo()
      e.preventDefault()
      return
    }
    if (this.editCfg.editable && (e.ctrlKey || e.metaKey) && (e.key === 'y' || e.key === 'Y')) {
      this.edit.redo()
      e.preventDefault()
      return
    }
    if ((e.ctrlKey || e.metaKey) && (e.key === 'c' || e.key === 'C')) {
      void this.copySelection()
      e.preventDefault()
      return
    }
    // Ctrl+V 不在此拦截:放行原生粘贴 → 触发 scroller 的 paste 事件(onPaste 拿原始 HTML);
    // 在此 preventDefault 会**阻止** paste 事件,反而退回净化路径。
    if ((e.ctrlKey || e.metaKey) && (e.key === 'a' || e.key === 'A')) {
      this.selectAll()
      this.render()
      e.preventDefault()
      return
    }
    // Ctrl+E 快速填充(Flash Fill):从目标列样例推断左侧源列变换,填其余空行
    if (this.editCfg.editable && (e.ctrlKey || e.metaKey) && (e.key === 'e' || e.key === 'E')) {
      this.flashFill()
      e.preventDefault()
      return
    }
    // 编辑进入(可编辑活动格、当前未在编辑):F2 / 打字 / Delete-Backspace 清空
    if (this.editCfg.editable && this.selActive && !this.isEditing()) {
      const { row, col } = this.selActive
      if (e.key === 'F2') {
        this.beginEdit(row, col)
        e.preventDefault()
        return
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (this.isCellEditable(row, col)) this.edit.clearRange({ top: row, left: col, bottom: row, right: col })
        e.preventDefault()
        return
      }
      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (this.beginEdit(row, col, e.key)) {
          e.preventDefault()
          return
        }
      }
    }
    const r = this.renderer
    if (!r || !this.selActive) return
    const maxRow = r.metrics.rows - 1
    const maxCol = r.metrics.cols - 1
    const ctrl = e.ctrlKey || e.metaKey
    let { row, col } = this.selActive
    let handled = true
    switch (e.key) {
      case 'ArrowUp': if (ctrl) { const j = jumpEdge(r, row, col, -1, 0); row = j.row; col = j.col } else row = Math.max(0, row - 1); break
      case 'ArrowDown': if (ctrl) { const j = jumpEdge(r, row, col, 1, 0); row = j.row; col = j.col } else row = Math.min(maxRow, row + 1); break
      case 'ArrowLeft': if (ctrl) { const j = jumpEdge(r, row, col, 0, -1); row = j.row; col = j.col } else col = Math.max(0, col - 1); break
      case 'ArrowRight': if (ctrl) { const j = jumpEdge(r, row, col, 0, 1); row = j.row; col = j.col } else col = Math.min(maxCol, col + 1); break
      case 'Home': col = 0; if (ctrl) row = 0; break
      case 'End': col = maxCol; if (e.ctrlKey) row = maxRow; break
      case 'PageUp': row = Math.max(0, row - this.pageRows()); break
      case 'PageDown': row = Math.min(maxRow, row + this.pageRows()); break
      case 'Enter': row = Math.min(maxRow, row + 1); break
      case 'Tab': col = e.shiftKey ? Math.max(0, col - 1) : Math.min(maxCol, col + 1); break
      default: handled = false
    }
    if (!handled) return
    e.preventDefault()
    const m = r.mergeAt(row, col)
    if (m) {
      row = m.top
      col = m.left
    }
    this.selMode = 'range'
    this.selRanges = [] // 键盘导航 → 回到单选
    this.selActive = { row, col }
    const extend = e.shiftKey && e.key !== 'Tab'
    if (!extend) this.selAnchor = { row, col }
    this.scrollActiveIntoView()
    this.hooks.onSelectionChange()
    this.render()
  }

  private scrollActiveIntoView(): void {
    if (this.selActive) this.scrollCellIntoView(this.selActive)
  }

  private scrollCellIntoView(c: Cell): void {
    const r = this.renderer
    const sc = this.els.scroller
    if (!r || !c) return
    const hw = r.metrics.rowHeaderWidth
    const hh = r.metrics.colHeaderHeight
    const fz = r.freezeGeometry
    let sx = sc.scrollLeft
    let sy = sc.scrollTop
    if (c.col >= fz.frozenCols) {
      const cl = r.metrics.colLeft(c.col)
      const cr = cl + r.metrics.colWidth(c.col)
      const viewW = this.view.width - hw
      if (cr > sx + viewW) sx = cr - viewW
      if (cl < sx + fz.frozenWidth) sx = cl - fz.frozenWidth
    }
    if (c.row >= fz.frozenRows) {
      const ct = r.metrics.rowTop(c.row)
      const cb = ct + r.metrics.rowHeight(c.row)
      const viewH = this.view.height - hh
      if (cb > sy + viewH) sy = cb - viewH
      if (ct < sy + fz.frozenHeight) sy = ct - fz.frozenHeight
    }
    sx = Math.max(0, sx)
    sy = Math.max(0, sy)
    if (sx !== sc.scrollLeft || sy !== sc.scrollTop) {
      sc.scrollLeft = sx
      sc.scrollTop = sy
      this.view.scrollX = sx
      this.view.scrollY = sy
    }
  }

  // ====================== 复制 ======================

  async copySelection(): Promise<void> {
    if (this.selRanges.length > 0) return this.copyMultiSelection() // 不连续多选 → 堆叠复制(1.13.0)
    const r = this.renderer
    const s = this.getSelection()
    const sheet = this.sheet
    const wb = this.workbook
    if (!r || !s || !sheet || !wb) return
    // 防超大选区卡死: 复制范围软上限
    const rowEnd = Math.min(s.bottom, s.top + 4999)
    const colEnd = Math.min(s.right, s.left + 255)
    const range = { top: s.top, left: s.left, bottom: rowEnd, right: colEnd }
    // 筛选中"只复制可见单元格"(对齐 Excel):跳过被筛掉的隐藏行。未筛选则恒真(手动隐藏行仍复制,同 Excel 默认)。
    const skipHidden = this.hasFilters()
    const rowVisible = (absRow: number) => !(skipHidden && sheet.rows.get(absRow)?.hidden)

    // 合并区(完全落在复制区内):左上格出 colspan/rowspan,其余被覆盖格不出 <td>
    const covered = new Set<string>()
    const spanAt = new Map<string, { rs: number; cs: number }>()
    for (const m of sheet.merges) {
      if (m.top < range.top || m.left < range.left || m.bottom > range.bottom || m.right > range.right) continue
      spanAt.set(cellKey(m.top, m.left), { rs: m.bottom - m.top + 1, cs: m.right - m.left + 1 })
      for (let rr = m.top; rr <= m.bottom; rr++) for (let cc = m.left; cc <= m.right; cc++) if (rr !== m.top || cc !== m.left) covered.add(cellKey(rr, cc))
    }
    // 先轻量统计图片总字节(不编码),判断是否超预算 → 降级为"无图 1:1 复制"
    let imageBytes = 0
    for (let row = range.top; row <= range.bottom; row++) {
      if (!rowVisible(row)) continue
      for (let col = range.left; col <= range.right; col++) {
        const id = sheet.cells.get(cellKey(row, col))?.dispImgId
        const ci = id ? wb.cellImages?.get(id) : undefined
        if (ci?.bytes) imageBytes += ci.bytes.length
      }
    }
    for (const im of sheet.images) {
      if (im.from.row >= range.top && im.from.row <= range.bottom && rowVisible(im.from.row) && im.from.col >= range.left && im.from.col <= range.right && im.bytes) imageBytes += im.bytes.length
    }
    const dropImages = imageBytes > CLIP_IMAGE_BUDGET_BYTES
    if (dropImages) {
      this.hooks.onEditEvent('permission-denied', {
        reason: 'copy',
        cells: [],
        message: `复制内容含图过多(约 ${Math.round(imageBytes / 1024 / 1024)} MB),已按无图复制以避免剪贴板超限`,
      })
    }

    // 图片按格归位(降级时跳过)。key 与快照引用对齐:DISPIMG → c:id,浮动 → f:序号(同 serializeSnapshot 顺序)
    // 带上 w/h(逻辑 px):WPS/Excel 解析剪贴板 HTML 用 <img width/height> 属性,不认 CSS max-width —— 不给就按原图
    // 像素尺寸贴入(产品图常几百上千 px → 贴进去巨大)。DISPIMG 按所在格大小,浮动图按其 EMU 尺寸。
    const colPx = (col: number) => Math.round(sheet.columns.get(col)?.width ?? sheet.defaultColWidth)
    const rowPx = (row: number) => Math.round(sheet.rows.get(row)?.height ?? sheet.defaultRowHeight)
    const imgAt = new Map<string, Array<{ key: string; url: string; w: number; h: number }>>()
    if (!dropImages) {
      const push = (k: string, key: string, url: string, w: number, h: number) => {
        const a = imgAt.get(k) ?? []
        a.push({ key, url, w, h })
        imgAt.set(k, a)
      }
      for (let row = range.top; row <= range.bottom; row++) {
        if (!rowVisible(row)) continue
        for (let col = range.left; col <= range.right; col++) {
          const id = sheet.cells.get(cellKey(row, col))?.dispImgId
          const ci = id ? wb.cellImages?.get(id) : undefined
          if (id && ci?.bytes && ci.mime) push(cellKey(row, col), `c:${id}`, `data:${ci.mime};base64,${bytesToB64(ci.bytes)}`, colPx(col), rowPx(row))
        }
      }
      let fi = 0
      for (const im of sheet.images) {
        if (im.from.row < range.top || im.from.row > range.bottom || !rowVisible(im.from.row) || im.from.col < range.left || im.from.col > range.right || !im.bytes || !im.mime) continue
        const w = im.extWidthEmu ? Math.round(emuToPx(im.extWidthEmu)) : colPx(im.from.col)
        const h = im.extHeightEmu ? Math.round(emuToPx(im.extHeightEmu)) : rowPx(im.from.row)
        push(cellKey(im.from.row, im.from.col), `f:${fi}`, `data:${im.mime};base64,${bytesToB64(im.bytes)}`, w, h)
        fi++
      }
    }

    const lines: string[] = []
    const htmlRows: string[] = []
    for (let row = range.top; row <= range.bottom; row++) {
      if (!rowVisible(row)) continue // 筛选中跳过被筛掉的行(只复制可见)
      const cells: string[] = []
      const htmlCells: string[] = []
      for (let col = range.left; col <= range.right; col++) {
        const text = r.cellText(row, col)
        cells.push(text)
        if (covered.has(cellKey(row, col))) continue // 被合并覆盖,不出 <td>(TSV 仍占位保持列对齐)
        const css = r.cellInlineStyle(row, col)
        const span = spanAt.get(cellKey(row, col))
        const spanAttr = span ? `${span.rs > 1 ? ` rowspan="${span.rs}"` : ''}${span.cs > 1 ? ` colspan="${span.cs}"` : ''}` : ''
        const imgHtml = (imgAt.get(cellKey(row, col)) ?? []).map((g) => `<img data-clip-img="${g.key}" width="${g.w}" height="${g.h}" src="${g.url}" style="width:${g.w}px;height:${g.h}px" />`).join('')
        htmlCells.push(`<td${spanAttr}${css ? ` style="${css}"` : ''}>${escapeHtml(text)}${imgHtml}</td>`)
      }
      lines.push(cells.join('\t'))
      htmlRows.push(`<tr>${htmlCells.join('')}</tr>`)
    }
    const tsv = lines.join('\n')
    // 瘦身快照嵌进 data-ooxml-clip:图片字节不进快照(只引用),由可见 <img> 携带 → 避免双重 base64;
    // 降级时去掉图片。粘贴时本组件读快照 + 回填 <img> 字节做 1:1;外部应用忽略属性,只读可见 table。
    const snap = serializeSnapshot(sheet, wb, range, { withImageBytes: false, rowVisible })
    const clip = encodeSnapshot(dropImages ? withoutImages(snap) : snap)
    const html = `<table data-ooxml-clip="${clip}" border="1" style="border-collapse:collapse">${htmlRows.join('')}</table>`
    // 优先写 text/plain + text/html(粘到 Word/Excel 保留表格与格式);
    // 非 HTTPS / 内网部署下 navigator.clipboard 不可用 → writeClipboard 自动退到 execCommand 兜底。
    await writeClipboard(tsv, html)
  }

  /**
   * 不连续多选复制(1.13.0):把各区域按出现顺序**逐行堆叠**成一个块 → TSV + HTML 表写剪贴板。
   * 覆盖最常见场景(Ctrl 点多个行头复制非相邻行);列对齐以各区自身宽度。粘到 Excel/WPS / app 内都成堆叠块。
   * 注:不带 ooxml-clip 快照(多区无单一矩形快照),app 内粘贴走 HTML 解析(值 + 基本样式)。
   */
  private async copyMultiSelection(): Promise<void> {
    const r = this.renderer
    const sheet = this.sheet
    if (!r || !sheet) return
    const skipHidden = this.hasFilters() // 筛选中只复制可见行(对齐 Excel)
    const lines: string[] = []
    const htmlRows: string[] = []
    for (const rg of this.getSelectionRanges()) {
      const rowEnd = Math.min(rg.bottom, rg.top + 4999)
      const colEnd = Math.min(rg.right, rg.left + 255)
      for (let row = rg.top; row <= rowEnd; row++) {
        if (skipHidden && sheet.rows.get(row)?.hidden) continue
        const cells: string[] = []
        const htmlCells: string[] = []
        for (let col = rg.left; col <= colEnd; col++) {
          const text = r.cellText(row, col) ?? ''
          cells.push(text.replace(/[\t\n]/g, ' '))
          const css = r.cellInlineStyle(row, col)
          htmlCells.push(`<td${css ? ` style="${css}"` : ''}>${escapeHtml(text)}</td>`)
        }
        lines.push(cells.join('\t'))
        htmlRows.push(`<tr>${htmlCells.join('')}</tr>`)
      }
    }
    const tsv = lines.join('\n')
    const html = `<table border="1" style="border-collapse:collapse">${htmlRows.join('')}</table>`
    await writeClipboard(tsv, html)
  }

  /**
   * paste 事件粘贴(Ctrl+V 主路径,绑在 scroller 上)。`e.clipboardData` 给的是**原始未净化** HTML/图片/文本 ——
   * 关键:`navigator.clipboard.read()`(pasteFromClipboard 用)会净化 HTML、删掉 `<style>` 块和注释,而 WPS/Excel
   * 的格式(CSS 类)、数字格式(mso-number-format)、内嵌图(VML o:gfxdata)全在那里面 → 走 read 必丢。paste 事件不净化。
   * 我们自己复制的快照(data-ooxml-clip)也一并原样拿到,1:1 不受影响。
   */
  /**
   * 统一出口(核心层唯一只读反馈点):**任何**改数据的操作撞只读 → EditController/控制器都经 `host.emit` 走到这里,
   * 按 `readOnlyPrompt` 配置(dialog/toast/none)弹一次内置提醒,再转壳事件。新增输入方式只要照常走 EditController
   * 的 API(其内 `isEditable` 中央闸门已逐格拦截 + emit permission-denied),无需各自重写只读检查/提醒。
   */
  private emitEditEvent(event: EditEventName, payload: unknown): void {
    if (event === 'permission-denied') {
      const p = payload as PermissionDeniedPayload
      // 改数据源的操作(paste/merge/unmerge/image-convert)撞只读 → 统一弹提醒;dimension(列宽行高=布局,非数据)不弹
      if (p?.reason && p.reason !== 'dimension') {
        this.readonlyPrompt.show(this.editCfg.readOnlyPrompt ?? 'dialog', p.message ?? '目标只读,操作已跳过', p.cells ?? [])
      }
    }
    this.hooks.onEditEvent(event, payload)
  }

  onPaste(e: ClipboardEvent): void {
    const dt = e.clipboardData
    if (!dt) return
    const html = dt.getData('text/html')
    const text = dt.getData('text/plain')
    const file = Array.from(dt.items ?? []).find((it) => it.kind === 'file' && it.type.startsWith('image/'))?.getAsFile()
    const hasContent = !!html || !!text || !!file
    // 只读提示(用户诉求):只读模式 / 落点只读 → 不静默,发 permission-denied 让壳 toast,用户知道为啥没粘上
    if (!this.editCfg.editable) {
      if (hasContent) { e.preventDefault(); this.emitEditEvent('permission-denied', { reason: 'paste', cells: [], message: '当前为只读模式,无法粘贴(开启编辑后再试)' } satisfies PermissionDeniedPayload) }
      return
    }
    // 落点/区域是否只读不在此预判 —— 交给 pasteRich/pasteSnapshot 的中央逐格 isEditable 闸门:可编辑的格照常粘,
    // 只读格自动跳过并收集 → 经 emitEditEvent 统一提醒。避免在输入层重写一遍只读检查(换输入方式不必重写)。
    if (html && this.pasteHtmlResult(html) !== null) { e.preventDefault(); return }
    if (file) { void this.pasteImageBlob(file); e.preventDefault(); return }
    if (text) { this.pasteText(text); e.preventDefault() }
  }

  /**
   * 从系统剪贴板粘贴(右键菜单"粘贴"等无 paste 事件的入口用)。`clipboard.read()` 拿 text/html —— 注意它会**净化**
   * HTML(删 `<style>`/注释),所以从 WPS/Excel 粘的格式不如 Ctrl+V(走 onPaste 的原始 HTML)全。否则单图 / TSV 兜底。
   */
  async pasteFromClipboard(behaviorOverride?: Partial<PasteBehavior> | null): Promise<boolean> {
    if (!this.editCfg.editable) {
      this.emitEditEvent('permission-denied', { reason: 'paste', cells: [], message: '当前为只读模式,无法粘贴(开启编辑后再试)' } satisfies PermissionDeniedPayload)
      return false
    }
    type Clip = {
      read?: () => Promise<Array<{ types: string[]; getType: (t: string) => Promise<Blob> }>>
      readText?: () => Promise<string>
    }
    const context = this.writeContext
    const at = this.selActive ?? undefined
    const clip = (navigator as unknown as { clipboard?: Clip }).clipboard
    try {
      if (clip?.read) {
        const items = await clip.read()
        for (const it of items) {
          if (it.types.includes('text/html')) {
            const html = await (await it.getType('text/html')).text()
            if (!this.isCurrentWriteContext(context)) return false
            const applied = this.pasteHtmlResult(html, at, behaviorOverride)
            if (applied !== null) return applied
          }
        }
        for (const it of items) {
          const imgType = it.types.find((t) => t.startsWith('image/'))
          if (!imgType) continue
          const image = await it.getType(imgType)
          if (!this.isCurrentWriteContext(context)) return false
          if (await this.pasteImageBlob(image, at)) return true
        }
      }
    } catch {
      /* read 受限/无权限 → 回退 readText */
    }
    try {
      if (!this.isCurrentWriteContext(context)) return false
      const text = await clip?.readText?.()
      return text && this.isCurrentWriteContext(context) ? this.pasteText(text, at) : false
    } catch {
      return false
    }
  }

  /**
   * 解析 Excel/WPS 复制的剪贴板 HTML(text/html)→ 富粘贴:值 + 字体/颜色/填充/边框/对齐 + 合并 + data-uri 图,
   * **整体单次撤销**。无 `<table>` 返 false(调用方回退 TSV)。at 缺省用活动格。
   */
  pasteRichHtml(html: string, at?: { row: number; col: number }, behaviorOverride?: Partial<PasteBehavior> | null): boolean {
    return this.pasteHtmlResult(html, at, behaviorOverride) === true
  }

  /** null = unrecognized HTML; false = recognized, but not applied. Never retry rejected content as plain text. */
  private pasteHtmlResult(html: string, at?: { row: number; col: number }, behaviorOverride?: Partial<PasteBehavior> | null): boolean | null {
    if (!this.editCfg.editable || !this.sheet) return false
    const sel = this.getSelection()
    const start = at ?? this.selActive ?? (sel ? { row: sel.top, col: sel.left } : null)
    if (!start) return false
    // 本组件自己复制的 → 用嵌在剪贴板里的完整快照做 1:1(跨实例 Vue3/Vue2/React 通用);否则走外部 HTML 近似解析
    const snap = parseSnapshotHtml(html)
    if (snap) return this.edit.pasteSnapshot(start, snap, behaviorOverride)
    const parsed = parseClipboardHtml(html)
    if (!parsed) return null
    return this.edit.pasteRich(start, parsed, behaviorOverride)
  }

  /** 读当前粘贴行为配置(完整)。 */
  getPasteBehavior(): PasteBehavior {
    return this.edit.getPasteBehavior()
  }
  /** 设粘贴行为默认(缺项回落默认);影响 Ctrl+V / 右键「粘贴」。右键「选择性粘贴」逐次预设走 pasteRichHtml 的第 3 参。 */
  setPasteBehavior(cfg: Partial<PasteBehavior> | null): void {
    this.edit.setPasteBehavior(cfg)
  }
  /** 打开「粘贴行为配置」面板(框架无关 DOM,三壳共用);应用即 setPasteBehavior。需 editable。 */
  openPasteConfigDialog(): boolean {
    if (!this.editCfg.editable) return false
    this.pasteConfigDialog.show({ current: this.edit.getPasteBehavior(), onSubmit: (cfg) => this.edit.setPasteBehavior(cfg) })
    return true
  }

  // ===== WPS「插入 → 图片」(浮动式 / 嵌入到单元格)=====
  /** 图片插入模式(WPS 图片下拉顶部单选):'float' 浮动式 / 'cell' 嵌入到单元格。默认 float。 */
  private imageInsertMode: 'float' | 'cell' = 'float'
  private isCurrentWriteContext(context: number): boolean {
    return !this.disposed && this.writeContext === context && !!this.editCfg.editable && !!this.sheet
  }
  getImageInsertMode(): 'float' | 'cell' { return this.imageInsertMode }
  setImageInsertMode(mode: 'float' | 'cell'): void { this.imageInsertMode = mode; this.hooks.onRenderTick() /* 刷新工具栏,下拉里模式单选的选中态即时更新 */ }
  /**
   * 插入一张图片 blob:mode='cell' 嵌入到单元格(DISPIMG 式,复用 pasteImageBlob);
   * 'float' 浮动图(锚在活动格 / at,默认 120×90px)。需 editable。单次撤销。
   */
  async insertImageBlob(blob: Blob, mode: 'float' | 'cell' = 'float', at?: { row: number; col: number }): Promise<boolean> {
    if (!this.editCfg.editable || !this.sheet) return false
    if (mode === 'cell') return this.pasteImageBlob(blob, at)
    const context = this.writeContext
    const sel = this.getSelection()
    const start = at ?? this.selActive ?? (sel ? { row: sel.top, col: sel.left } : { row: 0, col: 0 })
    const bytes = new Uint8Array(await blob.arrayBuffer())
    const mime = blob.type || 'image/png'
    const dataUrl = await blobToDataUrl(blob)
    // WPS 式初始尺寸:物理尺寸(自然像素 ÷ 图片DPI × 96)+ 上限拦截(最长边 ≤ 600px);对齐 WPS,避免高像素照片巨大
    const natural = await decodeImageSize(dataUrl)
    if (!this.isCurrentWriteContext(context)) return false
    const dim = computeInsertSize(natural, parseImageDpi(bytes, mime))
    const idx = this.addImage({ src: dataUrl, bytes, mime, from: { col: start.col, row: start.row, colOffEmu: 0, rowOffEmu: 0 }, extWidthEmu: pxToEmu(dim.width), extHeightEmu: pxToEmu(dim.height) })
    if (idx < 0) return false
    // 浮动图是 DOM overlay(<img>),render() 只 position 现有元素 → 新增图必须 build 重建 overlay 才显示
    if (this.renderer) void this.overlays.build(this.sheet, this.renderer, this.view)
    this.render()
    this.selectCell(start.row, start.col) // 选中锚点格,便于随后拖拽/嵌入
    return true
  }
  /**
   * WPS「图片 → 本地图片 / 批量插图」:弹系统文件选择器,选中的图片按 mode 插入。
   * 批量(multiple)时依次向下错开一行/一格避免叠一起。需 editable(且浏览器环境)。
   */
  openImagePicker(mode: 'float' | 'cell' = this.imageInsertMode, opts?: { multiple?: boolean }): boolean {
    if (!this.editCfg.editable || !this.sheet || typeof document === 'undefined') return false
    const context = this.writeContext
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = 'image/*'
    if (opts?.multiple) input.multiple = true
    input.style.position = 'fixed'
    input.style.left = '-9999px'
    input.addEventListener('change', () => {
      const files = Array.from(input.files ?? [])
      const base = this.selActive ?? (this.getSelection() ? { row: this.getSelection()!.top, col: this.getSelection()!.left } : { row: 0, col: 0 })
      void (async () => {
        if (!this.isCurrentWriteContext(context)) { input.remove(); return }
        // 超大图(> 1MB)→ 弹框问是否压缩(一次决定应用到本批所有超大图)
        const oversized = files.filter((f) => f.size > OVERSIZE_BYTES)
        let compress = false
        if (oversized.length) {
          const choice = await this.promptImageOversize(oversized.length, oversized.reduce((s, f) => s + f.size, 0))
          if (choice === null) { input.remove(); return } // 取消整批
          compress = choice
        }
        for (let i = 0; i < files.length; i++) {
          const blob = compress && files[i].size > OVERSIZE_BYTES ? await compressImageBlob(files[i]) : files[i]
          if (!this.isCurrentWriteContext(context)) break
          await this.insertImageBlob(blob, mode, { row: base.row + i, col: base.col })
        }
        input.remove()
      })()
    }, { once: true })
    document.body.appendChild(input)
    input.click()
    return true
  }
  /** 弹"图片较大是否压缩"框;resolve true=压缩 / false=保持原图 / null=取消整批。 */
  private promptImageOversize(count: number, totalBytes: number): Promise<boolean | null> {
    return new Promise((resolve) => {
      this.imageOversizeDialog.show({
        count,
        totalBytes,
        onCompress: () => resolve(true),
        onKeep: () => resolve(false),
        onCancel: () => resolve(null),
      })
    })
  }
  /** 把一张图片 blob 落到活动格(转内嵌图);剪贴板单图粘贴 / 拖文件进网格用。 */
  async pasteImageBlob(blob: Blob, at?: { row: number; col: number }): Promise<boolean> {
    if (!this.editCfg.editable || !this.sheet) return false
    const context = this.writeContext
    const sel = this.getSelection()
    const start = at ?? this.selActive ?? (sel ? { row: sel.top, col: sel.left } : { row: 0, col: 0 })
    const bytes = new Uint8Array(await blob.arrayBuffer())
    if (!this.isCurrentWriteContext(context)) return false
    const mime = blob.type || 'image/png'
    const idx = this.addImage({ src: '', bytes, mime, from: { col: start.col, row: start.row, colOffEmu: 0, rowOffEmu: 0 }, extWidthEmu: pxToEmu(96), extHeightEmu: pxToEmu(96) })
    if (idx < 0) return false
    const ok = this.convertImageToCell(idx, start.row, start.col)
    if (ok) {
      if (this.renderer) void this.overlays.build(this.sheet, this.renderer, this.view) // 清掉转换前的浮动 overlay
      this.selectCell(start.row, start.col)
      this.render() // 内嵌图画在 canvas(getCellImageEl 异步解码后重绘)
    }
    return ok
  }

  /**
   * 把 TSV(Excel/表格复制的制表符分隔文本)粘到选区左上角(无 at 时用活动格)。
   * 值类型自动推断(纯数字串→数字、`=`→公式)、跳过只读格;入命令栈可撤销。返回是否有改动。
   */
  pasteText(text: string, at?: { row: number; col: number }): boolean {
    if (!this.editCfg.editable || !this.sheet) return false
    const grid = parseClipboardGrid(text)
    if (!grid.length) return false
    const sel = this.getSelection()
    const start = at ?? this.selActive ?? (sel ? { row: sel.top, col: sel.left } : null)
    if (!start) return false
    const top = start.row
    const left = start.col
    const bottom = top + grid.length - 1
    const right = left + Math.max(1, ...grid.map((r) => r.length)) - 1
    return this.edit.editRange({ top, left, bottom, right }, grid)
  }

  // ====================== 查找 ======================

  /** 查找状态快照(壳渲染查找和替换对话框) */
  getFindState(): FindState {
    return {
      query: this.findQuery,
      matchCase: this.findMatchCase,
      wholeCell: this.findWholeCell,
      count: this.findHits.length,
      index: this.findIndex,
      replace: this.findReplace,
      scope: this.findScope,
      direction: this.findDirection,
      lookIn: this.findLookIn,
      wildcard: this.findWildcard,
    }
  }

  /** 「全部查找」结果列表(跨表命中:sheet 下标 + 表名 + 行列 + 显示值)。 */
  getFindResults(): { sheet: number; sheetName: string; row: number; col: number; value: string }[] {
    const wb = this.workbook
    return this.findHits.map((h) => ({ ...h, sheetName: wb?.sheets[h.sheet]?.name ?? '' }))
  }

  setFindQuery(q: string): void { this.findQuery = q; this.recomputeFind() }
  setFindMatchCase(b: boolean): void { this.findMatchCase = b; this.recomputeFind() }
  setFindWholeCell(b: boolean): void { this.findWholeCell = b; this.recomputeFind() }
  setFindScope(s: FindScope): void { this.findScope = s; this.recomputeFind() }
  setFindDirection(d: FindDirection): void { this.findDirection = d; this.recomputeFind() }
  setFindLookIn(l: FindLookIn): void { this.findLookIn = l; this.recomputeFind() }
  setFindWildcard(b: boolean): void { this.findWildcard = b; this.recomputeFind() }

  private findOptions() {
    return {
      query: this.findQuery, matchCase: this.findMatchCase, wholeCell: this.findWholeCell,
      wildcard: this.findWildcard, scope: this.findScope, direction: this.findDirection, lookIn: this.findLookIn,
    }
  }

  /** 重算命中并应用(query/选项变化时)。跨表命中,索引重置到第一处。 */
  private recomputeFind(): void {
    if (!this.workbook || !this.renderer || !this.findQuery) {
      this.findHits = []
      this.findIndex = -1
      this.renderer?.setFind([], -1)
      this.notifyFindChange()
      this.render()
      return
    }
    this.findHits = searchWorkbook(this.workbook, this.activeIndex, this.findOptions())
    this.findIndex = this.findHits.length ? 0 : -1
    this.applyFind()
  }

  /** 查找态变化通知(壳 + 对话框计数刷新)。 */
  private notifyFindChange(): void {
    this.hooks.onFindChange()
    this.findDialog.refresh()
  }

  /** 把当前活动表的命中应用到渲染器(高亮),并定位当前命中(必要时跨表跳转)。 */
  private applyFind(): void {
    const r = this.renderer
    if (!r) return
    const localHits = this.findHits.filter((h) => h.sheet === this.activeIndex).map((h) => ({ row: h.row, col: h.col }))
    const cur = this.findHits[this.findIndex]
    const localIdx = cur && cur.sheet === this.activeIndex
      ? localHits.findIndex((h) => h.row === cur.row && h.col === cur.col)
      : -1
    r.setFind(localHits, localIdx)
    this.notifyFindChange()
    if (cur && cur.sheet === this.activeIndex) this.selectCell(cur.row, cur.col) // 移动选区 + 滚动 + 重绘
    else this.render()
  }

  /** 打开 WPS 查找和替换对话框(框架无关;三壳只转发)。tab 缺省 'find'。 */
  openFindReplaceDialog(tab: 'find' | 'replace' = 'find'): void {
    if (this.findDialog.isOpen()) { this.findDialog.refresh(); return }
    this.findDialog.open({
      editable: !!this.editCfg.editable,
      initialTab: tab,
      getState: () => this.getFindState(),
      onQuery: (v) => this.setFindQuery(v),
      onReplace: (v) => this.setFindReplace(v),
      onMatchCase: (v) => this.setFindMatchCase(v),
      onWholeCell: (v) => this.setFindWholeCell(v),
      onWildcard: (v) => this.setFindWildcard(v),
      onScope: (v) => this.setFindScope(v),
      onDirection: (v) => this.setFindDirection(v),
      onLookIn: (v) => this.setFindLookIn(v),
      onFindNext: () => this.findNext(),
      onFindPrev: () => this.findPrev(),
      onFindAll: () => this.getFindResults(),
      onGotoResult: (gi) => this.gotoFindHit(gi),
      onReplaceOne: () => this.replaceCurrent(),
      onReplaceAll: () => this.replaceAll(),
      onClose: () => this.clearFind(),
    })
    this.hooks.onFindChange() // 让壳更新工具栏 active 态
  }

  isFindDialogOpen(): boolean { return this.findDialog.isOpen() }

  /** 关闭对话框 + 清查找态。 */
  closeFindReplaceDialog(): void {
    this.findDialog.close()
    this.clearFind()
  }

  /** 定位到第 gi 个全局命中;若在别的表 → 请求壳切表,rebuild 后由 pendingFindFocus 落位。 */
  private focusHit(gi: number): void {
    const hit = this.findHits[gi]
    if (!hit) return
    this.findIndex = gi
    if (hit.sheet !== this.activeIndex) {
      this.pendingFindFocus = { sheet: hit.sheet, row: hit.row, col: hit.col }
      this.hooks.onActiveSheetChange?.(hit.sheet) // 壳切 activeSheet → 触发 rebuild
    } else {
      this.applyFind()
    }
  }

  /** rebuild 重跑查找后调用:若有待定位命中且落在当前表,选中它。 */
  private resolvePendingFindFocus(): void {
    const pf = this.pendingFindFocus
    if (!pf || pf.sheet !== this.activeIndex) return
    this.pendingFindFocus = null
    const gi = this.findHits.findIndex((h) => h.sheet === this.activeIndex && h.row === pf.row && h.col === pf.col)
    if (gi >= 0) { this.findIndex = gi; this.applyFind() }
  }

  findNext(): void {
    if (!this.findHits.length) return
    this.focusHit((this.findIndex + 1) % this.findHits.length)
  }
  findPrev(): void {
    if (!this.findHits.length) return
    this.focusHit((this.findIndex - 1 + this.findHits.length) % this.findHits.length)
  }

  /** 「全部查找」结果表点某行 → 跳到该命中。 */
  gotoFindHit(gi: number): void {
    if (gi >= 0 && gi < this.findHits.length) this.focusHit(gi)
  }

  /** 关闭查找: 清 query + 命中(保留选项),清除高亮 */
  clearFind(): void {
    this.findQuery = ''
    this.findHits = []
    this.findIndex = -1
    this.pendingFindFocus = null
    this.renderer?.setFind([], -1)
    this.notifyFindChange()
    this.render()
  }

  // ====================== 替换(1.11.0,需 editable)======================
  // 替换作用于**活动表**(跨表命令栈批处理不支持,工作簿范围下也只替当前表);批注 lookIn 仅查不替。
  setFindReplace(text: string): void { this.findReplace = text }

  /** 按当前查找选项把字符串里的命中换掉;无命中返 null。 */
  private replaceInString(s: string): string | null {
    // wholeCell 或通配符 → 整格替换;否则子串正则替换所有匹配
    if (this.findWholeCell || this.findWildcard) {
      const m = buildMatcher(this.findOptions())
      return m && m(s) ? this.findReplace : null
    }
    const re = new RegExp(escapeRegExp(this.findQuery), this.findMatchCase ? 'g' : 'gi')
    return re.test(s) ? s.replace(re, this.findReplace) : null
  }

  /** 替换当前命中格(替换后重算命中并定位下一个);返回是否替换了。 */
  replaceCurrent(): boolean {
    if (!this.editCfg.editable || !this.findQuery || this.findLookIn === 'comment') return false
    const hit = this.findHits[this.findIndex]
    if (!hit) return false
    if (hit.sheet !== this.activeIndex) { this.findNext(); return false } // 替换仅限活动表
    if (!this.isCellEditable(hit.row, hit.col)) { this.findNext(); return false }
    const next = this.replaceInString(this.getCellEditString(hit.row, hit.col))
    if (next == null) { this.findNext(); return false }
    if (!this.editCell(hit.row, hit.col, next)) return false
    this.recomputeFind() // 该格替换后可能不再命中 → 重算
    return true
  }

  /** 全部替换(活动表);返回替换的格数(整体单次撤销)。 */
  replaceAll(): number {
    const wb = this.workbook
    if (!this.editCfg.editable || !this.findQuery || !wb || this.findLookIn === 'comment') return 0
    // 只替活动表命中(scope=workbook 时其它表不动)
    const hits = searchWorkbook(wb, this.activeIndex, { ...this.findOptions(), scope: 'sheet' })
    const cells: { row: number; col: number; value: CellValue }[] = []
    for (const h of hits) {
      if (!this.isCellEditable(h.row, h.col)) continue
      const next = this.replaceInString(this.getCellEditString(h.row, h.col))
      if (next != null) cells.push({ row: h.row, col: h.col, value: next })
    }
    if (!cells.length || !this.edit.setCellsBatch(cells)) return 0
    this.recomputeFind()
    return cells.length
  }

  // ====================== 自动筛选 ======================

  /** 当前是否有列处于筛选中(工具栏「清除筛选」启用判断) */
  hasFilters(): boolean {
    return this.filterState.size > 0
  }

  /** 筛选数据区底行: 正常用 af.bottom;若 af 只含表头(bottom===top)则延伸到数据末行 */
  private filterDataBottom(): number {
    const s = this.sheet!
    const af = s.autoFilterRange!
    return af.bottom > af.top ? af.bottom : s.dimension.rows - 1
  }

  /** 某列(自动筛选数据区)的去重值,数值/中文自然排序 */
  private distinctColumnValues(col: number): string[] {
    const r = this.renderer
    const s = this.sheet
    if (!r || !s?.autoFilterRange) return []
    const af = s.autoFilterRange
    const set = new Set<string>()
    const bottom = this.filterDataBottom()
    for (let row = af.top + 1; row <= bottom; row++) set.add(r.cellText(row, col) || BLANK)
    return [...set].sort(new Intl.Collator(undefined, { numeric: true }).compare)
  }

  /** 取一格喂给条件引擎的三元(显示文本 + 数值 + 日期 ms)。 */
  private filterCellValue(row: number, col: number): FilterCellValue {
    const text = this.renderer?.cellText(row, col) || ''
    const raw = this.sheet ? getCellValue(this.sheet, row, col) : null
    let num: number | null = null
    let dateMs: number | null = null
    if (typeof raw === 'number') num = raw
    else if (raw instanceof Date) dateMs = raw.getTime()
    if (num === null) { const t = text.replace(/,/g, '').trim(); if (t && /^-?\d+(\.\d+)?$/.test(t)) num = Number(t) }
    if (dateMs === null && text) { const p = Date.parse(text); if (!isNaN(p)) dateMs = p }
    return { text, num, dateMs }
  }

  /** 重算筛选导致的隐藏行并应用到模型(行隐藏机制 → 几何归零) */
  private applyFilters(): void {
    const r = this.renderer
    const s = this.sheet
    if (!r || !s?.autoFilterRange) return
    const af = s.autoFilterRange
    const bottom = this.filterDataBottom()
    if (!this.filterState.size) this.restoreFilteredRows(s, this.filterOrigHidden)
    else if (!this.filterOrigHidden.size) {
      for (let row = af.top + 1; row <= bottom; row++) this.filterOrigHidden.set(row, s.rows.get(row)?.hidden ?? false)
      trackUnfilteredRows(s, this.filterOrigHidden)
    }
    // 预解析条件(前十项/平均 依整列数值折算成具体数字比较)
    const resolvedConds = new Map<number, FilterCondition>()
    for (const [col, f] of this.filterState) {
      if ('cond' in f) {
        let cond = f.cond
        if (cond.type === 'top10' || cond.type === 'aboveAvg' || cond.type === 'belowAvg') {
          const nums: number[] = []
          for (let row = af.top + 1; row <= bottom; row++) { const n = this.filterCellValue(row, col).num; if (n !== null) nums.push(n) }
          cond = resolveDynamicCondition(cond, nums)
        }
        resolvedConds.set(col, cond)
      }
    }
    for (let row = af.top + 1; this.filterState.size > 0 && row <= bottom; row++) {
      const orig = this.filterOrigHidden.get(row) ?? false
      let excluded = false
      for (const [col, f] of this.filterState) {
        if ('values' in f) {
          if (!f.values.has(r.cellText(row, col) || BLANK)) { excluded = true; break }
        } else {
          if (!matchesCondition(resolvedConds.get(col)!, this.filterCellValue(row, col))) { excluded = true; break }
        }
      }
      const hidden = orig || excluded
      const info = s.rows.get(row)
      if (info) info.hidden = hidden
      else if (hidden) s.rows.set(row, { height: s.defaultRowHeight, hidden: true })
    }
    r.setFilteredCols(new Set(this.filterState.keys()))
    r.rebuildMetrics()
    this.refreshContentSize()
    this.clearSelection()
    this.hooks.onFilterChange()
    this.render()
  }

  /** 点中下拉按钮 / 命令式: 打开某列筛选浮层(算去重值 + 已选 + 屏幕位置) */
  /** 列表型数据验证下拉:在箭头处弹可选值菜单(复用右键菜单宿主),点选 → editCell(undo 可回退)。 */
  private openDataValidationPicker(cell: { row: number; col: number }, e: MouseEvent): void {
    const sheet = this.sheet
    if (!sheet) return
    const rule = findValidationRuleAt(sheet, cell.row, cell.col)
    if (rule && rule.type !== 'list') return
    const options = rule ? liveListOptions(rule, this.workbook, sheet) : sheet.dataValidationLists?.find(
      (l) => cell.row >= l.range.top && cell.row <= l.range.bottom && cell.col >= l.range.left && cell.col <= l.range.right,
    )?.options
    if (!options?.length) return
    const items: MenuItem[] = options.map((o) => ({ label: o, action: () => this.editCell(cell.row, cell.col, o) }))
    this.menuHost.show(e.clientX, e.clientY, items)
  }

  /** 选中带"输入提示"的数据验证格时,在格旁弹黄色气泡;否则隐藏。render() 末尾调用(随滚动跟手)。 */
  private updateValidationBubble(): void {
    const a = this.selActive
    const sheet = this.sheet
    if (!a || !sheet) return this.hideValidationBubble()
    const rule = findValidationRuleAt(sheet, a.row, a.col)
    if (!rule || !rule.showInputMessage || (!rule.prompt && !rule.promptTitle)) return this.hideValidationBubble()
    const rect = this.rectOf(a.row, a.col)
    const host = this.els.renderArea.getBoundingClientRect()
    if (!rect) return this.hideValidationBubble()
    // 出视口(滚走)→ 隐藏
    if (rect.x + rect.w < 0 || rect.y + rect.h < 0 || rect.x > this.view.width || rect.y > this.view.height) return this.hideValidationBubble()
    const x = host.left + rect.x + rect.w
    const y = host.top + rect.y + rect.h
    const sig = `${a.row}:${a.col}:${Math.round(x)}:${Math.round(y)}`
    if (sig === this.bubbleSig) return
    this.bubbleSig = sig
    this.validationPrompt.showInputBubble(x, y, rule.prompt ?? '', rule.promptTitle)
  }
  private hideValidationBubble(): void {
    if (this.bubbleSig) { this.bubbleSig = ''; this.validationPrompt.hideInputBubble() }
  }

  /** 点表头筛选下拉 / 命令式:打开某列筛选浮层(WPS 式分页签:按内容 + 条件筛选;core DOM 三壳共用)。 */
  openFilterPopup(col: number, initialTab: 'values' | 'condition' = 'values'): void {
    const r = this.renderer
    const s = this.sheet
    if (!r || !s?.autoFilterRange) return
    const rect = r.cellScreenRect(this.view, s.autoFilterRange.top, col)
    // 网格 CSS 坐标 → 视口坐标(浮层挂 body,position:fixed)
    const ra = this.els.renderArea.getBoundingClientRect()
    let x = ra.left + rect.x
    let y = ra.top + rect.y + rect.h
    if (typeof window !== 'undefined') {
      if (x + 274 > window.innerWidth) x = Math.max(4, window.innerWidth - 278)
      if (y + 360 > window.innerHeight) y = Math.max(4, ra.top + rect.y - 360)
    }
    const values = this.distinctColumnValues(col)
    const f = this.filterState.get(col)
    this.filterPopupHost.show({
      values,
      selected: f && 'values' in f ? [...f.values] : null,
      sortDir: this.sortCol === col ? this.sortDir : null,
      colType: inferFilterColType(values),
      currentCond: f && 'cond' in f ? f.cond : null,
      condActive: !!(f && 'cond' in f),
      x, y, initialTab,
      onSort: (dir) => this.sortColumn(col, dir),
      onApplyValues: (checked) => this.applyFilterValues(col, checked, values.length),
      onApplyCondition: (cond) => this.applyFilterCondition(col, cond),
      onClear: () => { this.filterState.delete(col); this.applyFilters() },
      onClose: () => this.hooks.onFilterChange(),
    })
    this.hooks.onFilterChange()
  }

  closeFilterPopup(): void {
    this.filterPopupHost.close()
    this.hooks.onFilterChange()
  }

  /** 「按内容」确定:勾选值落筛选态(全选=取消该列;子集=保留;空集=全隐藏)。 */
  applyFilterValues(col: number, checked: string[], distinctCount?: number): void {
    if (!this.sheet?.autoFilterRange) return
    const count = distinctCount ?? this.distinctColumnValues(col).length
    if (checked.length >= count) this.filterState.delete(col)
    else this.filterState.set(col, { values: new Set(checked) })
    this.applyFilters()
  }

  /** 打开某列筛选浮层并直达「条件筛选」页(程序化 / 数据 tab 入口)。1.16.0 */
  openFilterConditionDialog(col: number): void {
    this.openFilterPopup(col, 'condition')
  }
  /** 设/清某列条件筛选(cond=null 清除该列筛选)。 */
  applyFilterCondition(col: number, cond: FilterCondition | null): boolean {
    if (!this.sheet?.autoFilterRange) return false
    if (cond) this.filterState.set(col, { cond })
    else this.filterState.delete(col)
    this.applyFilters()
    return true
  }

  /** 清除当前表全部筛选 */
  clearAllFilters(): void {
    if (!this.filterState.size) return
    this.filterState.clear()
    this.applyFilters()
  }

  private restoreFilteredRows(sheet: SheetModel, hidden: Map<number, boolean>): void {
    for (const [row, orig] of hidden) {
      const info = sheet.rows.get(row)
      if (info) info.hidden = orig
    }
    hidden.clear()
  }

  /** Restore only the named worksheet's unfiltered row visibility. */
  resetFilter(sheet: SheetModel | null | undefined): void {
    const state = sheet && this.sheetFilters.get(sheet)
    if (sheet && state) {
      this.restoreFilteredRows(sheet, state.hidden)
      state.columns.clear()
    }
    this.filterPopupHost.close()
    this.hooks.onFilterChange()
  }

  private releaseFilterStates(): void {
    for (const [sheet, state] of this.sheetFilters) this.restoreFilteredRows(sheet, state.hidden)
    this.sheetFilters.clear()
    this.filterOrigHidden.clear()
    this.filterState.clear()
  }

  clearFilterState(): void {
    this.releaseFilterStates()
    if (this.sheet) this.sheetFilters.set(this.sheet, { columns: this.filterState, hidden: this.filterOrigHidden })
    this.filterPopupHost.close()
    this.hooks.onFilterChange()
  }

  /** 工具栏「筛选」: 切换自动筛选。无则按选区(或整张已用区)新建,使下拉按钮出现。 */
  toggleAutoFilter(): void {
    const s = this.sheet
    const r = this.renderer
    if (!s || !r) return
    if (s.autoFilterRange) {
      this.resetFilter(s) // 恢复筛选隐藏的行 + 清状态
      s.autoFilterRange = undefined
    } else {
      const sel = this.getSelection()
      const multi = sel && !(sel.top === sel.bottom && sel.left === sel.right)
      s.autoFilterRange = multi
        ? { ...sel! }
        : { top: 0, left: 0, bottom: Math.max(0, s.dimension.rows - 1), right: Math.max(0, s.dimension.cols - 1) }
    }
    r.setFilteredCols(new Set())
    r.rebuildMetrics()
    this.refreshContentSize()
    this.hooks.onFilterChange()
    this.render()
  }

  // ====================== 排序 ======================

  /** 当前排序状态(壳可读以显示指示) */
  getSortState(): { col: number; dir: 'asc' | 'desc' | null } {
    return { col: this.sortCol, dir: this.sortDir }
  }

  /** 按活动单元格所在列排序;若当前表未开启自动筛选,先按选区/已用区建立筛选范围。 */
  sortActiveColumn(dir: 'asc' | 'desc'): boolean {
    const s = this.sheet
    const active = this.getActiveCell()
    if (!s || !active) return false
    if (!s.autoFilterRange) this.toggleAutoFilter()
    if (!s.autoFilterRange || active.col < s.autoFilterRange.left || active.col > s.autoFilterRange.right) return false
    this.sortColumn(active.col, dir)
    return this.sortCol === active.col && this.sortDir === dir
  }

  // ===== 条件格式编辑(1.9.0)需 `conditionalFormat` + `editable` 配置 =====
  /** 当前表的条件格式规则集(只读副本)。 */
  getConditionalRules(): ConditionalRule[] {
    return this.sheet ? this.sheet.conditional.slice() : []
  }
  /** 新增一条规则;未给 id 自动派 `cf-u<n>`、origin 默认 'user'。返回新 id 或 false。 */
  addConditionalRule(rule: Partial<ConditionalRule> & Pick<ConditionalRule, 'ranges' | 'type'>): string | false {
    if (!this.editCfg.conditionalFormat || !this.sheet) return false
    const id = rule.id ?? `cf-u${this.cfSeq++}`
    const priorMax = this.sheet.conditional.reduce((m, r) => Math.max(m, r.priority || 0), 0)
    const full: ConditionalRule = { priority: priorMax + 1, ...rule, id, origin: rule.origin ?? 'user' }
    if (!this.edit.setConditionalRules([...this.sheet.conditional, full])) return false
    this.render()
    return id
  }
  /** 按 id 改一条规则(浅合并 patch);编辑 parsed 规则会改其 raw 中的可视字段(色/名)以留住阈值。 */
  updateConditionalRule(id: string, patch: Partial<ConditionalRule>): boolean {
    if (!this.editCfg.conditionalFormat || !this.sheet) return false
    const idx = this.sheet.conditional.findIndex((r) => r.id === id)
    if (idx < 0) return false
    const next = this.sheet.conditional.slice()
    next[idx] = { ...next[idx], ...patch, dirty: true } // 编辑过 → dirty,导出按模型写(不再原样回写 raw)
    if (!this.edit.setConditionalRules(next)) return false
    this.render()
    return true
  }
  /** 按 id 删一条规则。 */
  removeConditionalRule(id: string): boolean {
    if (!this.editCfg.conditionalFormat || !this.sheet) return false
    const next = this.sheet.conditional.filter((r) => r.id !== id)
    if (next.length === this.sheet.conditional.length) return false
    if (!this.edit.setConditionalRules(next)) return false
    this.render()
    return true
  }
  /** 整表替换规则集(对话框"应用"用)。 */
  setConditionalRules(rules: ConditionalRule[]): boolean {
    if (!this.editCfg.conditionalFormat || !this.sheet) return false
    if (!this.edit.setConditionalRules(rules)) return false
    this.render()
    return true
  }
  /** 打开条件格式管理对话框(框架无关 DOM,三壳共用)。需 `conditionalFormat` + `editable`。 */
  openConditionalFormatDialog(): boolean {
    if (!this.editCfg.conditionalFormat || !this.editCfg.editable || !this.sheet) return false
    this.cfDialog.show({
      rules: this.sheet.conditional,
      selection: this.getSelection(),
      genId: () => `cf-u${this.cfSeq++}`,
      onApply: (rules) => { this.setConditionalRules(rules) },
    })
    return true
  }

  /** 打开 WPS 式透视表入口:确认选区字段后生成静态透视汇总表。需 `pivotTable` + `editable` 配置。 */
  openPivotTableDialog(): boolean {
    const sel = this.getSelection()
    if (!this.editCfg.pivotTable) return false
    if (!sel || !this.renderer || !this.sheet || !this.editCfg.editable) return false
    const fields = this.pivotFieldOptions(sel)
    if (fields.length < 2) return false
    this.pivotDialog.show({
      rangeLabel: `${colLabel(sel.left)}${sel.top + 1}:${colLabel(sel.right)}${sel.bottom + 1}`,
      defaultOutputCell: `${colLabel(Math.min(sel.right + 2, MAX_GRID_COLS - 2))}${sel.top + 1}`,
      onSubmit: (output) => this.createPivotTableFromSelection({ output }),
    })
    return true
  }

  /** 兼容旧 API:基于当前选区创建静态透视汇总表。 */
  createPivotTableFromSelection(opts: { rowFieldIndex?: number; valueFieldIndex?: number; output?: PivotOutputChoice } = {}): boolean {
    const sel = this.getSelection()
    if (!sel) return this.failPivot('透视表创建失败:请先选择包含表头且至少两列两行的数据区域。')
    const layout: Partial<PivotTableLayout> = {}
    if (opts.rowFieldIndex != null) layout.rows = [opts.rowFieldIndex]
    if (opts.valueFieldIndex != null) layout.values = [{ field: opts.valueFieldIndex, summary: 'sum' }]
    return this.createPivotTable({ sourceRange: sel, output: opts.output, layout, showPanel: true })
  }

  /** 通过 API 直接创建静态透视表,不依赖页面选区或对话框。需 `pivotTable` + `editable` 配置。 */
  createPivotTable(opts: CreatePivotTableOptions): boolean {
    const r = this.renderer
    const wb = this.workbook
    if (!this.editCfg.pivotTable) return this.failPivot('透视表创建失败:未开启透视表功能(pivotTable 配置,默认关闭)。')
    if (!r || !wb) return this.failPivot('透视表创建失败:工作簿尚未加载完成。')
    if (!this.editCfg.editable) return this.failPivot('透视表创建失败:请先开启编辑模式。')
    const sourceIndex = opts.sourceSheetIndex ?? this.activeIndex
    const s = wb.sheets[sourceIndex]
    if (!s) return this.failPivot('透视表创建失败:源工作表不存在。')
    const sel = opts.sourceRange ?? this.getSelection()
    if (!sel || sel.bottom <= sel.top || sel.right <= sel.left) return this.failPivot('透视表创建失败:请先选择包含表头且至少两列两行的数据区域。')

    const headers: string[] = []
    for (let col = sel.left; col <= sel.right; col++) headers.push(this.pivotCellText(s, sel.top, col) || `字段${col - sel.left + 1}`)
    const fieldOptions = this.pivotFieldOptionsForSheet(s, sel)

    // 显式给了行或值字段 → 沿用(编程 API,缺一边自动补);否则空白起步(对话框),不猜字段,等用户在面板勾选。
    const explicit = !!(opts.layout?.rows?.length || opts.layout?.values?.length)
    let initialLayout: PivotTableLayout
    if (explicit) {
      const fieldCount = headers.length
      let rowFieldOffset = (opts.layout?.rows?.[0] ?? -1) - sel.left
      let valueFieldOffset = (opts.layout?.values?.[0]?.field ?? -1) - sel.left
      if (valueFieldOffset < 0) valueFieldOffset = (fieldOptions.find((f) => f.numeric)?.index ?? -1) - sel.left
      if (rowFieldOffset < 0) rowFieldOffset = (fieldOptions.find((f) => f.index !== sel.left + valueFieldOffset)?.index ?? -1) - sel.left
      if (valueFieldOffset < 0 || valueFieldOffset >= fieldCount) return this.failPivot('透视表创建失败:请选择有效的值字段。')
      if (rowFieldOffset < 0 || rowFieldOffset === valueFieldOffset) rowFieldOffset = valueFieldOffset === 0 ? 1 : 0
      if (rowFieldOffset < 0 || rowFieldOffset >= fieldCount) return this.failPivot('透视表创建失败:请选择有效的行字段。')
      initialLayout = normalizePivotLayout(opts.layout, sel.left + rowFieldOffset, sel.left + valueFieldOffset)
    } else {
      initialLayout = { filters: opts.layout?.filters?.map((rule) => ({ ...rule, values: rule.values?.slice() })) ?? [], columns: [], rows: [], values: [] }
    }
    const built = this.buildPivotRows(s, sel, fieldOptions, initialLayout, [])
    if (!built) return this.failPivot('透视表创建失败:值字段没有可汇总的数据。')

    const output = opts.output ?? { kind: 'current-sheet' as const, cell: `${colLabel(sel.right + 2)}${sel.top + 1}` }
    const at = output.kind === 'new-sheet' ? { row: 0, col: 0 } : parseCellRef(output.cell)
    if (!at) return this.failPivot('透视表创建失败:请输入有效的生成位置,例如 H1。')
    const outTop = at.row
    const outLeft = at.col
    const outWidth = Math.max(1, ...built.rows.map((row) => row.length))
    if (outLeft + outWidth - 1 >= MAX_GRID_COLS) return this.failPivot('透视表创建失败:生成位置超出最大列数。')
    const range = { top: outTop, left: outLeft, bottom: outTop + built.rows.length - 1, right: outLeft + outWidth - 1 }
    if (range.bottom >= MAX_GRID_ROWS) return this.failPivot('透视表创建失败:生成位置超出最大行数。')
    if (output.kind === 'current-sheet') {
      for (let row = range.top; row <= range.bottom; row++) {
        for (let col = range.left; col <= range.right; col++) {
          if (!this.isCellEditable(row, col)) return this.failPivot('透视表创建失败:生成区域包含只读单元格,请换一个位置或选择新建工作表。')
        }
      }
    }

    this.edit.ensureBaseline()
    const snap = cloneWorkbook(wb)
    const outSheet = output.kind === 'new-sheet' ? createPivotSheet(wb) : s
    for (let rr = 0; rr < built.rows.length; rr++) {
      for (let cc = 0; cc < built.rows[rr].length; cc++) setCellValue(outSheet, outTop + rr, outLeft + cc, built.rows[rr][cc])
    }
    const pivot: PivotTableModel = {
      name: `PivotTable${outSheet.pivotTables.length + 1}`,
      range,
      fields: headers,
      source: { sheetIndex: sourceIndex, range: { ...sel } },
      layout: clonePivotLayout(initialLayout),
      collapsed: [],
      rowGroups: built.groups.map((g) => ({ row: outTop + g.rowOffset, key: g.key })),
      buttons: [
        { row: outTop, col: outLeft, label: built.rowLabel, kind: 'row' as const },
        { row: outTop, col: outLeft + 1, label: built.valueLabel, kind: 'data' as const },
      ],
    }
    outSheet.pivotTables.push(pivot)
    this.edit.pushUndoExternal({ kind: 'restore-wb', snapshot: snap })
    this.edit.markDirtyExternal()
    if (output.kind === 'new-sheet') {
      wb.activeSheet = wb.sheets.indexOf(outSheet)
      this.hooks.onActiveSheetChange?.(wb.activeSheet)
      this.rebuild(outSheet, wb, this.view.zoom, this.rendererOpts)
    } else {
      r.rebuildMetrics()
      this.refreshContentSize()
      void this.overlays.build(s, r, this.view)
    }
    this.selectCell(outTop, outLeft)
    if (opts.showPanel) this.showPivotPanel({ sourceSheet: s, outSheet, sourceRange: { ...sel }, outRange: range, fields: fieldOptions, layout: initialLayout })
    return true
  }

  private showPivotPanel(ctx: { sourceSheet: SheetModel; outSheet: SheetModel; sourceRange: MergeRange; outRange: MergeRange; fields: PivotFieldOption[]; layout: PivotTableLayout }): void {
    this.pivotPanel.show({
      fields: ctx.fields,
      filterValues: pivotFilterValues(ctx.sourceSheet, ctx.sourceRange, ctx.fields),
      layout: ctx.layout,
      onChange: (layout) => {
        const table = ctx.outSheet.pivotTables.find((p) => p.range.top === ctx.outRange.top && p.range.left === ctx.outRange.left)
        if (!table) return
        table.layout = clonePivotLayout(layout)
        if (!this.recomputePivot(ctx.outSheet, table)) return
        ctx.outRange.bottom = table.range.bottom
        ctx.outRange.right = table.range.right
        this.renderer?.rebuildMetrics()
        this.refreshContentSize()
        if (this.sheet && this.renderer) void this.overlays.build(this.sheet, this.renderer, this.view)
        this.render()
      },
    })
  }

  /**
   * 透视表的唯一重算入口:读 pivot.source/layout/collapsed → 重建静态结果 → 清旧区写新区 →
   * 刷新 range/buttons/rowGroups。被面板改布局、源数据"活刷新"、折叠/展开三处共用,避免逻辑分叉。
   */
  private recomputePivot(hostSheet: SheetModel, pivot: PivotTableModel): boolean {
    const wb = this.workbook
    if (!wb || !pivot.source || !pivot.layout) return false
    const sourceSheet = wb.sheets[pivot.source.sheetIndex]
    if (!sourceSheet) return false
    const fields = this.pivotFieldOptionsForSheet(sourceSheet, pivot.source.range)
    const built = this.buildPivotRows(sourceSheet, pivot.source.range, fields, pivot.layout, pivot.collapsed ?? [])
    if (!built) return false
    const top = pivot.range.top
    const left = pivot.range.left
    const width = Math.max(1, ...built.rows.map((row) => row.length))
    const newBottom = top + built.rows.length - 1
    const newRight = left + width - 1
    // 清"旧 ∪ 新"区(折叠后新区更小,残留行要清掉),再写新结果
    const clearBottom = Math.max(pivot.range.bottom, newBottom)
    const clearRight = Math.max(pivot.range.right, newRight)
    for (let row = top; row <= clearBottom; row++) {
      for (let col = left; col <= clearRight; col++) hostSheet.cells.delete(cellKey(row, col))
    }
    for (let rr = 0; rr < built.rows.length; rr++) {
      for (let cc = 0; cc < built.rows[rr].length; cc++) setCellValue(hostSheet, top + rr, left + cc, built.rows[rr][cc])
    }
    pivot.range = { top, left, bottom: newBottom, right: newRight }
    pivot.buttons = [
      { row: top, col: left, label: built.rowLabel, kind: 'row' },
      { row: top, col: left + 1, label: built.valueLabel, kind: 'data' },
    ]
    pivot.rowGroups = built.groups.map((g) => ({ row: top + g.rowOffset, key: g.key }))
    return true
  }

  /**
   * 源数据"活刷新":任何模型变更(编辑/粘贴/撤销/重做都经 onModelChange)后,把所有透视表按其源区域重算,
   * 让结果跟着源数据走(WPS 透视表的"活"语义)。重算用 setCellValue 直接改模型(不经命令栈,不再触发
   * onModelChange),pivotRefreshing 兜底防重入。功能开关关闭或无透视表时零开销。
   */
  private refreshPivotsAfterEdit(): void {
    if (this.pivotRefreshing || !this.editCfg.pivotTable) return
    const wb = this.workbook
    if (!wb) return
    let any = false
    for (const sh of wb.sheets) if ((sh.pivotTables?.length ?? 0) > 0) { any = true; break }
    if (!any) return
    this.pivotRefreshing = true
    try {
      for (const hostSheet of wb.sheets) {
        for (const pivot of hostSheet.pivotTables ?? []) {
          if (pivot.source && pivot.layout) this.recomputePivot(hostSheet, pivot)
        }
      }
    } finally {
      this.pivotRefreshing = false
    }
  }

  /** 折叠/展开某个外层行分组(行字段 ≥2 时由折叠按钮触发),重算并重绘。 */
  private togglePivotGroup(tableIdx: number, key: string): void {
    const sheet = this.sheet
    if (!sheet) return
    const pivot = sheet.pivotTables[tableIdx]
    if (!pivot) return
    const collapsed = new Set(pivot.collapsed ?? [])
    if (collapsed.has(key)) collapsed.delete(key)
    else collapsed.add(key)
    pivot.collapsed = [...collapsed]
    if (!this.recomputePivot(sheet, pivot)) return
    this.renderer?.rebuildMetrics()
    this.refreshContentSize()
    if (this.renderer) void this.overlays.build(sheet, this.renderer, this.view)
    this.render()
  }

  /**
   * 重建透视结果为二维单元格数组(框架无关纯计算)。
   * 行字段第 1 个为外层分组,其余为内层明细 → 多行字段时产出可折叠的"大纲"(外层分组行带小计 +
   * 内层缩进明细);单行字段退化为扁平(每个值一行,无折叠)。列字段横向展开,值字段可多个。
   * groups 列出可折叠的分组表头行(相对 top 的偏移 + 外层 key),供渲染折叠按钮 + 命中测试。
   */
  private buildPivotRows(sourceSheet: SheetModel, sel: MergeRange, fields: PivotFieldOption[], layout: PivotTableLayout, collapsed: string[] = []): { rows: Array<Array<string | number>>; rowLabel: string; valueLabel: string; groups: Array<{ rowOffset: number; key: string }> } | null {
    const rowIndexes = layout.rows
    const valueRules = layout.values
    // 空透视表:还没选任何行/值字段 → 占位框(用户在右侧面板勾选字段后会重算填充,对齐 WPS/Excel 空白起步)
    if (!rowIndexes.length && !valueRules.length) {
      return { rows: [['数据透视表']], rowLabel: '数据透视表', valueLabel: '', groups: [] }
    }
    const columns = valueRules.length ? layout.columns : [] // 无值字段时列展开无意义
    const collapsedSet = new Set(collapsed)
    const ruleNumeric = valueRules.map((rule) => fields.find((f) => f.index === rule.field)?.numeric ?? false) // 循环不变量,预存避免每行 find
    const fieldLabel = (index: number) => fields.find((f) => f.index === index)?.label ?? `字段${index + 1}`

    const filteredRows: number[] = []
    for (let row = sel.top + 1; row <= sel.bottom; row++) {
      if (pivotRowKept(sourceSheet, row, layout.filters)) filteredRows.push(row)
    }

    const colKeys = uniqueSorted(filteredRows.map((row) => keyFor(sourceSheet, row, columns)))
    const effectiveColKeys = colKeys.length ? colKeys : ['']
    const valueLabels = valueRules.map((rule) => `${pivotSummaryLabel(rule.summary)}: ${fieldLabel(rule.field)}`)
    const header: Array<string | number> = [rowIndexes.length ? (rowIndexes.map(fieldLabel).join('/') || '行标签') : '总计']
    for (const colKey of effectiveColKeys) {
      for (const label of valueLabels) header.push(colKey ? `${colKey} ${label}` : label)
    }

    // colKey → [每个值规则一个累加器]
    type ColAccs = Map<string, PivotAcc[]>
    const accInto = (ca: ColAccs, colKey: string, row: number): void => {
      let accs = ca.get(colKey)
      if (!accs) ca.set(colKey, (accs = valueRules.map(() => emptyPivotAcc())))
      for (let v = 0; v < valueRules.length; v++) {
        const raw = sourceSheet.cells.get(cellKey(row, valueRules[v].field))?.raw
        const n = pivotNumber(raw)
        addPivotAcc(accs[v], ruleNumeric[v] && n != null ? n : null, raw)
      }
    }
    const lineOf = (label: string, ca: ColAccs): Array<string | number> => {
      const line: Array<string | number> = [label]
      effectiveColKeys.forEach((colKey) => {
        const accs = ca.get(colKey)
        for (let v = 0; v < valueRules.length; v++) line.push(accs ? resolvePivotAcc(accs[v], valueRules[v].summary) : 0)
      })
      return line
    }

    // 只有值字段(无行字段)→ 整体一行总计
    if (!rowIndexes.length) {
      const ca: ColAccs = new Map()
      for (const row of filteredRows) accInto(ca, columns.length ? keyFor(sourceSheet, row, columns) : '', row)
      return { rows: [header, lineOf('总计', ca)], rowLabel: header[0] as string, valueLabel: valueLabels.join('/'), groups: [] }
    }

    const outerField = rowIndexes[0]
    const innerFields = rowIndexes.slice(1)
    const hasHierarchy = innerFields.length > 0
    interface OuterGroup { subtotal: ColAccs; inner: Map<string, ColAccs> }
    const outerGroups = new Map<string, OuterGroup>()
    for (const row of filteredRows) {
      const outerKey = keyFor(sourceSheet, row, [outerField])
      const colKey = columns.length ? keyFor(sourceSheet, row, columns) : ''
      let g = outerGroups.get(outerKey)
      if (!g) outerGroups.set(outerKey, (g = { subtotal: new Map(), inner: new Map() }))
      accInto(g.subtotal, colKey, row)
      if (hasHierarchy) {
        const innerKey = keyFor(sourceSheet, row, innerFields)
        let ic = g.inner.get(innerKey)
        if (!ic) g.inner.set(innerKey, (ic = new Map()))
        accInto(ic, colKey, row)
      }
    }
    if (!outerGroups.size) return null

    const grand: PivotAcc[][] = effectiveColKeys.map(() => valueRules.map(() => emptyPivotAcc()))
    const rows: Array<Array<string | number>> = [header]
    const groups: Array<{ rowOffset: number; key: string }> = []
    for (const outerKey of uniqueSorted([...outerGroups.keys()])) {
      const g = outerGroups.get(outerKey)!
      effectiveColKeys.forEach((colKey, ci) => {
        const accs = g.subtotal.get(colKey)
        if (accs) for (let v = 0; v < valueRules.length; v++) mergePivotAcc(grand[ci][v], accs[v])
      })
      if (hasHierarchy) {
        groups.push({ rowOffset: rows.length, key: outerKey })
        rows.push(lineOf(`  ${outerKey}`, g.subtotal)) // 分组表头(=小计);前导空格给折叠按钮让位
        if (!collapsedSet.has(outerKey)) {
          for (const innerKey of uniqueSorted([...g.inner.keys()])) rows.push(lineOf(`　　${innerKey}`, g.inner.get(innerKey)!))
        }
      } else {
        rows.push(lineOf(outerKey, g.subtotal)) // 单行字段:扁平,每个值一行
      }
    }
    const grandLine: Array<string | number> = ['总计']
    for (let ci = 0; ci < effectiveColKeys.length; ci++) for (let v = 0; v < valueRules.length; v++) grandLine.push(resolvePivotAcc(grand[ci][v], valueRules[v].summary))
    rows.push(grandLine)
    return { rows, rowLabel: header[0] as string, valueLabel: valueLabels.join('/'), groups }
  }

  private failPivot(message: string): false {
    console.warn(`[ooxml-preview] ${message}`)
    if (typeof window !== 'undefined') window.alert(message)
    return false
  }

  private pivotFieldOptions(sel: MergeRange): PivotFieldOption[] {
    const s = this.sheet
    if (!s) return []
    return this.pivotFieldOptionsForSheet(s, sel)
  }

  private pivotFieldOptionsForSheet(s: SheetModel, sel: MergeRange): PivotFieldOption[] {
    if (sel.bottom <= sel.top) return []
    const out: PivotFieldOption[] = []
    for (let col = sel.left; col <= sel.right; col++) {
      let numeric = 0
      for (let row = sel.top + 1; row <= sel.bottom; row++) {
        if (pivotNumber(s.cells.get(cellKey(row, col))?.raw) != null) numeric++
      }
      out.push({ index: col, label: this.pivotCellText(s, sel.top, col) || `字段${col - sel.left + 1}`, numeric: numeric > 0 })
    }
    return out
  }

  private pivotCellText(sheet: SheetModel, row: number, col: number): string {
    if (sheet === this.sheet && this.renderer) return this.renderer.cellText(row, col).trim()
    const raw = sheet.cells.get(cellKey(row, col))?.raw
    return raw == null ? '' : String(raw).trim()
  }

  /**
   * 按某列对自动筛选数据区排序(只读视图重排:移动行内容 + 行高,不改文件)。
   * 合并区与数据区相交则拒绝(与 Excel 一致)。排序前会清除该表筛选,避免行索引快照错位。
   */
  sortColumn(col: number, dir: 'asc' | 'desc'): void {
    const r = this.renderer
    const s = this.sheet
    if (!r || !s?.autoFilterRange) return
    const af = s.autoFilterRange
    const top = af.top + 1
    const bottom = this.filterDataBottom()
    const left = af.left
    const right = af.right
    if (bottom <= top) return // 不足两行数据,无需排序
    if (col < left || col > right) return
    // 合并区相交 → 拒绝(Excel 行为)
    for (const m of s.merges) {
      if (!(m.bottom < top || m.top > bottom || m.right < left || m.left > right)) {
        console.warn('[ooxml-preview] 排序区域含合并单元格,已跳过(与 Excel 一致)')
        return
      }
    }
    // 先清筛选(恢复隐藏行 + 清状态),避免按行索引的快照在重排后错位
    this.resetFilter(s)

    // 收集每行 [left..right] 的单元格 + 行信息 + 排序键
    type Entry = { key: CellModel['raw']; cells: CellModel[]; rowInfo: RowInfo | undefined }
    const entries: Entry[] = []
    for (let row = top; row <= bottom; row++) {
      const cells: CellModel[] = []
      for (let c = left; c <= right; c++) {
        const cell = s.cells.get(cellKey(row, c))
        if (cell) cells.push(cell)
      }
      const keyCell = s.cells.get(cellKey(row, col))
      entries.push({ key: keyCell ? keyCell.raw : null, cells, rowInfo: s.rows.get(row) })
    }
    // 稳定排序:空值恒排末尾(不随方向翻转),其余按类型/数值/文本比较
    const sign = dir === 'asc' ? 1 : -1
    const order = entries.map((_, i) => i)
    order.sort((a, b) => {
      const ka = entries[a].key
      const kb = entries[b].key
      const ba = isBlankValue(ka)
      const bb = isBlankValue(kb)
      if (ba && bb) return a - b
      if (ba) return 1
      if (bb) return -1
      const c = compareCellValues(ka, kb)
      return c !== 0 ? sign * c : a - b
    })
    // 清空旧区段,再按新顺序回填
    for (let row = top; row <= bottom; row++) {
      for (let c = left; c <= right; c++) s.cells.delete(cellKey(row, c))
      s.rows.delete(row)
    }
    for (let i = 0; i < order.length; i++) {
      const targetRow = top + i
      const e = entries[order[i]]
      for (const cell of e.cells) {
        cell.row = targetRow
        s.cells.set(cellKey(targetRow, cell.col), cell)
      }
      if (e.rowInfo) s.rows.set(targetRow, e.rowInfo)
    }
    this.sortCol = col
    this.sortDir = dir
    r.rebuildMetrics()
    this.refreshContentSize()
    this.clearSelection()
    this.hooks.onFilterChange() // 浮层/工具栏据此重算排序指示
    this.render()
  }

  /** 多关键字排序(WPS 自定义排序);在自动筛选数据区内按 keys 依次比较,稳定,空值恒末尾。需 autoFilter。 */
  sortByKeys(keys: { col: number; dir: 'asc' | 'desc' }[]): boolean {
    const r = this.renderer
    const s = this.sheet
    if (!r || !s?.autoFilterRange || !keys.length) return false
    const af = s.autoFilterRange
    const top = af.top + 1
    const bottom = this.filterDataBottom()
    const left = af.left
    const right = af.right
    if (bottom <= top) return false
    for (const m of s.merges) if (!(m.bottom < top || m.top > bottom || m.right < left || m.left > right)) return false
    this.resetFilter(s)
    type Entry = { keys: CellModel['raw'][]; cells: CellModel[]; rowInfo: RowInfo | undefined }
    const entries: Entry[] = []
    for (let row = top; row <= bottom; row++) {
      const cells: CellModel[] = []
      for (let c = left; c <= right; c++) { const cell = s.cells.get(cellKey(row, c)); if (cell) cells.push(cell) }
      entries.push({ keys: keys.map((k) => s.cells.get(cellKey(row, k.col))?.raw ?? null), cells, rowInfo: s.rows.get(row) })
    }
    const order = entries.map((_, i) => i)
    order.sort((a, b) => {
      for (let ki = 0; ki < keys.length; ki++) {
        const sign = keys[ki].dir === 'asc' ? 1 : -1
        const ka = entries[a].keys[ki]
        const kb = entries[b].keys[ki]
        const ba = isBlankValue(ka)
        const bb = isBlankValue(kb)
        if (ba && bb) continue
        if (ba) return 1
        if (bb) return -1
        const c = compareCellValues(ka, kb)
        if (c !== 0) return sign * c
      }
      return a - b
    })
    for (let row = top; row <= bottom; row++) { for (let c = left; c <= right; c++) s.cells.delete(cellKey(row, c)); s.rows.delete(row) }
    for (let i = 0; i < order.length; i++) {
      const targetRow = top + i
      const e = entries[order[i]]
      for (const cell of e.cells) { cell.row = targetRow; s.cells.set(cellKey(targetRow, cell.col), cell) }
      if (e.rowInfo) s.rows.set(targetRow, e.rowInfo)
    }
    r.rebuildMetrics()
    this.refreshContentSize()
    this.clearSelection()
    this.hooks.onFilterChange()
    this.render()
    return true
  }
  /** 打开自定义排序对话框(多关键字)。需 autoFilter(否则不弹)。 */
  openSortDialog(): boolean {
    const s = this.sheet
    if (!s?.autoFilterRange) return false
    const af = s.autoFilterRange
    const cols: { index: number; label: string }[] = []
    for (let c = af.left; c <= af.right; c++) {
      const header = getCellText(s, af.top, c)
      cols.push({ index: c, label: header ? `${header}(${colLabel(c)})` : colLabel(c) })
    }
    this.sortDialog.show({ columns: cols, onApply: (keys) => { this.sortByKeys(keys) } })
    return true
  }

  // ====================== 编辑配置(E0:闸门) ======================

  /** 设置编辑配置(默认只读;壳在挂载 + props 变化时调) */
  setEditConfig(cfg: EditConfig): void {
    this.editCfg = cfg ?? {}
    this.edit.setPasteBehavior(this.editCfg.pasteBehavior ?? null) // 粘贴行为默认(缺项回落默认)
    this.edit.refreshEngine() // recalc/formulaEngine 可能变了 → 重置引擎并按需点火
    if (this.renderer) { this.renderer.showFillHandle = !!this.editCfg.editable; this.render() } // 填充柄随 editable 实时显隐
  }

  /** 该格当前是否可编辑(综合 editable + editableTargets 白名单 + readOnlyRanges + cellReadOnly) */
  isCellEditable(row: number, col: number): boolean {
    return this.sheet ? resolveEditable(this.sheet, row, col, this.editCfg) : false
  }

  /**
   * **运行时**改可编辑白名单(2026-06-08 新增) —— 不动 `:editableTargets` prop,
   * 直接覆盖 `editCfg.editableTargets`. 立即重绘以反映只读光标变化.
   * 传 `undefined` = 关闭白名单(默认全可编辑);`[]` = 全只读;单值或数组 = 白名单.
   */
  setEditableTargets(targets: EditConfig['editableTargets']): void {
    this.editCfg = { ...this.editCfg, editableTargets: targets }
    this.render() // editable 状态变了, 重绘以触发外部 cell-style 钩子重算 (可视化只读/可编辑)
  }

  /** 当前生效的可编辑白名单(运行时 setEditableTargets 或初始 prop). 用 `undefined` 表示未启用白名单 */
  getEditableTargets(): EditConfig['editableTargets'] {
    return this.editCfg.editableTargets
  }

  // ---- 命令式编辑 API(委托 EditController;E1) ----
  editCell(row: number, col: number, value: CellValue): boolean {
    return this.edit.editCell(row, col, value)
  }
  editRange(range: MergeRange, values: CellValue[][]): boolean {
    return this.edit.editRange(range, values)
  }
  clearRange(range: MergeRange): boolean {
    return this.edit.clearRange(range)
  }
  /** 给区域套样式覆盖(E5;粗体/对齐/填充等);editable 时走命令栈(可撤销 + 发 cell-change + 记脏) */
  setStyle(range: MergeRange, patch: CellStyleOverride): boolean {
    return this.edit.setStyle(range, patch)
  }

  // ---- 背景色 / 字体色 回显 + 修改(WPS 风格工具栏用) ----
  /** 活动格当前背景填充色(#RRGGBB);无填充/非纯色 → 默认白 #FFFFFF。 */
  getActiveFillColor(): string {
    const a = this.selActive
    const snap = a ? this.edit.getCellSnapshot(a.row, a.col) : null
    const fill = snap?.style?.fill
    return (fill && fill.type === 'solid' && toHex6(fill.fgColor)) || '#FFFFFF'
  }
  /** 活动格当前字体色(#RRGGBB);缺省黑 #000000。 */
  getActiveFontColor(): string {
    const a = this.selActive
    const snap = a ? this.edit.getCellSnapshot(a.row, a.col) : null
    return toHex6(snap?.style?.font?.color) || '#000000'
  }
  /** 给当前选区设背景填充色(null = 清除填充);editable 时入命令栈。 */
  setSelectionFill(color: string | null): boolean {
    const sel = this.getSelection()
    if (!sel) return false
    return this.setStyle(sel, { fill: color ? { type: 'solid', fgColor: color } : { type: 'none' } })
  }
  /** 给当前选区设字体色;editable 时入命令栈。 */
  setSelectionFontColor(color: string): boolean {
    const sel = this.getSelection()
    if (!sel) return false
    return this.setStyle(sel, { font: { color } })
  }
  // ===== 格式刷(1.12.0,需 editable)=====
  /** 启动格式刷:采样活动格的样式 → 进入"刷"状态;下次选区完成即刷上。sticky=连续刷。 */
  startFormatPainter(sticky = false): boolean {
    const a = this.selActive
    if (!this.editCfg.editable || !a) return false
    const st = this.edit.getCellSnapshot(a.row, a.col)?.style
    if (!st) return false
    this.painterStyle = {
      font: { ...st.font },
      fill: { ...st.fill },
      borders: { ...st.borders },
      hAlign: st.hAlign,
      vAlign: st.vAlign,
      wrapText: st.wrapText,
      shrinkToFit: st.shrinkToFit,
      textRotation: st.textRotation,
      indent: st.indent,
      numFmt: st.numFmt,
    }
    this.painterSticky = sticky
    this.hooks.onSelectionChange() // 工具栏 active 态刷新
    return true
  }
  /** 格式刷是否处于待刷状态(工具栏 active / 光标用)。 */
  isFormatPainterArmed(): boolean {
    return !!this.painterStyle
  }
  /** 退出格式刷。 */
  cancelFormatPainter(): void {
    if (!this.painterStyle) return
    this.painterStyle = null
    this.painterSticky = false
    this.els.scroller.style.cursor = ''
    this.hooks.onSelectionChange()
  }
  /** 选区完成后(onMouseUp)若 armed → 把采样样式刷到当前选区;非连续则退出。 */
  private applyFormatPainterIfArmed(): void {
    if (!this.painterStyle) return
    const sel = this.getSelection()
    if (sel) this.setStyle(sel, this.painterStyle)
    if (!this.painterSticky) {
      this.painterStyle = null
      this.hooks.onSelectionChange()
    }
  }

  /** 给当前选区设数字格式代码(numFmt);editable 时入命令栈。1.11.0 */
  setSelectionNumberFormat(code: string): boolean {
    const sel = this.getSelection()
    if (!sel) return false
    return this.setStyle(sel, { numFmt: code })
  }
  /** 打开数字格式编辑对话框(框架无关 DOM,三壳共用)。需 editable + 选区。1.11.0 */
  openNumberFormatDialog(): boolean {
    const sel = this.getSelection()
    const a = this.selActive
    if (!this.editCfg.editable || !sel || !a || !this.sheet) return false
    const snap = this.edit.getCellSnapshot(a.row, a.col)
    this.numFmtDialog.show({
      sampleValue: getCellValue(this.sheet, a.row, a.col),
      currentCode: snap?.style?.numFmt ?? 'General',
      date1904: !!this.workbook?.date1904,
      onApply: (code) => { this.setSelectionNumberFormat(code) },
    })
    return true
  }
  // ===== 批注编辑(1.11.0,需 editable)=====
  /** 读某格批注(无则 ''). */
  getCellComment(row: number, col: number): string {
    return this.sheet?.cells.get(cellKey(row, col))?.comment ?? ''
  }
  /** 设/清某格批注(空串 = 删除);单次撤销。 */
  setCellComment(row: number, col: number, comment: string): boolean {
    if (!this.editCfg.editable) return false
    const ok = this.edit.setCellComment(row, col, comment)
    if (ok) this.render()
    return ok
  }
  /** 打开批注编辑对话框(默认活动格);需 editable。 */
  openCommentEditor(row?: number, col?: number): boolean {
    const a = this.selActive
    const r = row ?? a?.row
    const c = col ?? a?.col
    if (!this.editCfg.editable || r == null || c == null || !this.isCellEditable(r, c)) return false
    this.commentDialog.show({
      cellRef: `${colLabel(c)}${r + 1}`,
      current: this.getCellComment(r, c),
      onApply: (text) => { this.setCellComment(r, c, text) },
    })
    return true
  }

  // ---- 自动换行(WPS 风格 toggle) ----
  /** 当前选区里 wrapText 的整体态:'all' 全开 / 'none' 全关 / 'mixed' 混合。空选区→'none'。 */
  getSelectionWrapState(): 'all' | 'none' | 'mixed' {
    const sel = this.getSelection()
    if (!sel || !this.sheet) return 'none'
    let yes = 0
    let no = 0
    for (let r = sel.top; r <= sel.bottom; r++) {
      for (let c = sel.left; c <= sel.right; c++) {
        const snap = this.edit.getCellSnapshot(r, c)
        if (snap?.style?.wrapText) yes++
        else no++
        if (yes && no) return 'mixed'
      }
    }
    return yes ? 'all' : 'none'
  }
  /** 切换当前选区的"自动换行"(WPS 风格):全 wrap → 全关;否则 → 全开。
   *  失效行高缓存让 autofit 按新 wrap 重撑(只扩不缩);editable 时入命令栈(单次撤销 style)。
   *  注:undo 回滚 style 但不回滚行高,与现有 setStyle/autofit "只扩不缩"语义一致。 */
  toggleWrapTextOnSelection(): boolean {
    if (!this.editCfg.editable) return false
    const sel = this.getSelection()
    if (!sel || !this.sheet) return false
    const target = this.getSelectionWrapState() !== 'all'
    invalidateAutofit(this.sheet) // 必须先失效,setStyle 会同步触发 render→autofit
    return this.setStyle(sel, { wrapText: target })
  }
  /** 合并区域(G1;清空被覆盖格,只留左上锚点);editable 时入命令栈 */
  mergeCells(range: MergeRange): boolean {
    return this.edit.mergeCells(range)
  }
  /** 拆分区域内的合并(G1);editable 时入命令栈 */
  unmergeCells(range: MergeRange): boolean {
    return this.edit.unmergeCells(range)
  }

  // ===== WPS 工具栏样式便利(1.16.0;把已有 setStyle 能力接成"开始"板块工具)=====
  /** 活动格字体态回显(工具栏 toggle 高亮用)。 */
  getSelectionFontState(): { bold: boolean; italic: boolean; underline: boolean; underlineStyle?: 'single' | 'double'; name?: string; size?: number } {
    const a = this.selActive
    const f = a ? this.edit.getCellSnapshot(a.row, a.col)?.style?.font : null
    return { bold: !!f?.bold, italic: !!f?.italic, underline: !!f?.underline, underlineStyle: f?.underlineStyle, name: f?.name, size: f?.size }
  }
  /** 活动格对齐态回显(工具栏 active 用)。 */
  getSelectionAlignState(): { hAlign?: HAlign; vAlign?: VAlign; indent?: number } {
    const a = this.selActive
    const st = a ? this.edit.getCellSnapshot(a.row, a.col)?.style : null
    return { hAlign: st?.hAlign, vAlign: st?.vAlign, indent: st?.indent }
  }
  /** 切换选区字体粗体/斜体/下划线/删除线(读活动格当前值取反,套整个选区)。 */
  toggleSelectionFont(prop: 'bold' | 'italic' | 'underline' | 'strike'): boolean {
    const sel = this.getSelection()
    if (!sel) return false
    const a = this.selActive
    const f = a ? this.edit.getCellSnapshot(a.row, a.col)?.style?.font : null
    const cur = prop === 'strike' ? !!f?.strike : this.getSelectionFontState()[prop]
    return this.setStyle(sel, { font: { [prop]: !cur } })
  }
  /** 设选区下划线样式:none=无 / single=单下划线 / double=双下划线(WPS 下划线 ▾)。 */
  setSelectionUnderline(style: 'none' | 'single' | 'double'): boolean {
    const sel = this.getSelection()
    if (!sel) return false
    return style === 'none'
      ? this.setStyle(sel, { font: { underline: false, underlineStyle: undefined } })
      : this.setStyle(sel, { font: { underline: true, underlineStyle: style } })
  }
  /** 设选区字体名。 */
  setSelectionFontName(name: string): boolean {
    const sel = this.getSelection()
    return sel ? this.setStyle(sel, { font: { name } }) : false
  }
  /** 设选区字号(pt)。 */
  setSelectionFontSize(size: number): boolean {
    const sel = this.getSelection()
    return sel ? this.setStyle(sel, { font: { size } }) : false
  }
  /** 增/减选区字号(读活动格当前值 ± delta,范围 5~409 同 Excel)。 */
  adjustSelectionFontSize(delta: number): boolean {
    const cur = this.getSelectionFontState().size ?? 11
    return this.setSelectionFontSize(Math.max(5, Math.min(409, cur + delta)))
  }
  /** 剪切(复制 + 清内容);需 editable。 */
  async cutSelection(): Promise<boolean> {
    const sel = this.getSelection()
    if (!this.editCfg.editable || !sel) return false
    await this.copySelection()
    return this.clearRange(sel)
  }
  /** 清除选区格式(字体/填充/边框/对齐/数字格式回默认;不动值);需 editable。 */
  clearSelectionFormat(): boolean {
    const sel = this.getSelection()
    if (!this.editCfg.editable || !sel) return false
    const none: BorderEdge = { style: 'none', color: '#000000' }
    return this.setStyle(sel, {
      font: { bold: false, italic: false, underline: false, strike: false },
      fill: { type: 'none' },
      borders: { top: none, bottom: none, left: none, right: none },
      hAlign: 'general', vAlign: 'bottom', wrapText: false, indent: 0, numFmt: 'General',
    })
  }
  /** 增/减选区小数位(读活动格数字格式,加/减一位 0);常见单段格式;需 editable。 */
  adjustSelectionDecimals(delta: number): boolean {
    const sel = this.getSelection()
    const a = this.selActive
    if (!this.editCfg.editable || !sel || !a) return false
    let code = this.edit.getCellSnapshot(a.row, a.col)?.style?.numFmt || 'General'
    if (code === 'General' || code === '@') code = '0'
    const m = /\.(0+)/.exec(code)
    const cur = m ? m[1].length : 0
    const next = Math.max(0, Math.min(20, cur + delta))
    const stripped = code.replace(/\.0+/g, '')
    const pct = stripped.includes('%')
    const core = stripped.replace('%', '') + (next > 0 ? '.' + '0'.repeat(next) : '')
    return this.setSelectionNumberFormat(pct ? core + '%' : core)
  }
  /** 给当前选区套样式覆盖(单元格样式预设等用);editable 时入命令栈。 */
  applySelectionStyle(patch: CellStyleOverride): boolean {
    const sel = this.getSelection()
    return sel ? this.setStyle(sel, patch) : false
  }
  /**
   * 填充(WPS/Excel 向下/右/上/左):以选区首(尾)行/列为源,复制到其余格。需 editable。
   *  - 源是**公式** → 按偏移重写相对引用(=A1 向下 → =A2);否则复制值。
   *  - `mode`:all=值+格式(默认,同 Ctrl+D)/ values=仅值 / formats=仅格式。单次撤销。
   */
  fillSelection(dir: 'down' | 'right' | 'up' | 'left', mode: 'all' | 'values' | 'formats' = 'all'): boolean {
    const sel = this.getSelection()
    const sheet = this.sheet
    if (!this.editCfg.editable || !sel || !sheet) return false
    const valueFor = (srcRow: number, srcCol: number, row: number, col: number): CellValue | undefined => {
      if (mode === 'formats') return undefined
      const sc = sheet.cells.get(cellKey(srcRow, srcCol))
      if (sc?.type === 'formula' && sc.formula) return offsetFormulaRefs(sc.formula, row - srcRow, col - srcCol)
      return getCellValue(sheet, srcRow, srcCol)
    }
    const styleFrom = (r: number, c: number) => (mode !== 'values' ? { row: r, col: c } : undefined)
    const jobs: { row: number; col: number; value?: CellValue; styleFrom?: { row: number; col: number } }[] = []
    const vertical = dir === 'down' || dir === 'up'
    if (vertical) {
      const srcRow = dir === 'down' ? sel.top : sel.bottom
      if (sel.bottom === sel.top) return false
      for (let col = sel.left; col <= sel.right; col++)
        for (let row = sel.top; row <= sel.bottom; row++) {
          if (row === srcRow) continue
          jobs.push({ row, col, value: valueFor(srcRow, col, row, col), styleFrom: styleFrom(srcRow, col) })
        }
    } else {
      const srcCol = dir === 'right' ? sel.left : sel.right
      if (sel.right === sel.left) return false
      for (let row = sel.top; row <= sel.bottom; row++)
        for (let col = sel.left; col <= sel.right; col++) {
          if (col === srcCol) continue
          jobs.push({ row, col, value: valueFor(row, srcCol, row, col), styleFrom: styleFrom(row, srcCol) })
        }
    }
    const ok = jobs.length ? this.edit.fillCells(jobs) : false
    if (ok) this.render()
    return ok
  }
  /** 序列填充(WPS「序列」对话框):方向按选区形状(高≥宽→向下,否则向右),首格为起点,按 spec 生成后续。 */
  fillSeries(spec: SeriesSpec): boolean {
    const sel = this.getSelection()
    const sheet = this.sheet
    if (!this.editCfg.editable || !sel || !sheet) return false
    const jobs: { row: number; col: number; value?: CellValue; styleFrom?: { row: number; col: number } }[] = []
    const vertical = sel.bottom - sel.top >= sel.right - sel.left
    if (vertical) {
      const count = sel.bottom - sel.top
      if (count <= 0) return false
      for (let col = sel.left; col <= sel.right; col++) {
        const series = generateSeries(getCellValue(sheet, sel.top, col), count, spec)
        for (let i = 0; i < series.length; i++) jobs.push({ row: sel.top + 1 + i, col, value: series[i], styleFrom: { row: sel.top, col } })
      }
    } else {
      const count = sel.right - sel.left
      if (count <= 0) return false
      for (let row = sel.top; row <= sel.bottom; row++) {
        const series = generateSeries(getCellValue(sheet, row, sel.left), count, spec)
        for (let i = 0; i < series.length; i++) jobs.push({ row, col: sel.left + 1 + i, value: series[i], styleFrom: { row, col: sel.left } })
      }
    }
    const ok = jobs.length ? this.edit.fillCells(jobs) : false
    if (ok) this.render()
    return ok
  }
  /** 打开序列对话框。 */
  openFillSeriesDialog(): boolean {
    if (!this.editCfg.editable || !this.getSelection()) return false
    this.seriesDialog.show({ onApply: (spec) => { this.fillSeries(spec) } })
    return true
  }
  /**
   * 快速填充(Flash Fill,Ctrl+E):从活动格所在**目标列**已手打的样例,推断左侧源列的变换,
   * 填其余空行。需 editable + 目标列左侧有源列 + 目标列至少 1 个样例。单次撤销。返回是否填了值。
   */
  flashFill(): boolean {
    const sheet = this.sheet
    const a = this.selActive
    if (!this.editCfg.editable || !sheet || !a || a.col === 0) return false
    const targetCol = a.col
    // 行范围:多行选区优先;否则用紧邻左列(targetCol-1)含活动行的连续数据块
    const sel = this.getSelection()
    let top: number, bottom: number
    if (sel && sel.bottom > sel.top) { top = sel.top; bottom = sel.bottom }
    else {
      const probe = targetCol - 1
      const maxRow = (sheet.dimension?.rows ?? a.row + 1) - 1
      top = a.row; while (top > 0 && getCellText(sheet, top - 1, probe).trim() !== '') top--
      bottom = a.row; while (bottom < maxRow && getCellText(sheet, bottom + 1, probe).trim() !== '') bottom++
    }
    // 源列:从 targetCol-1 向左,连续"该范围内有数据"的列
    let firstCol = targetCol
    for (let c = targetCol - 1; c >= 0; c--) {
      let hasData = false
      for (let r = top; r <= bottom && !hasData; r++) if (getCellText(sheet, r, c).trim() !== '') hasData = true
      if (!hasData) break
      firstCol = c
    }
    if (firstCol === targetCol) return false // 无源列
    const sourceCols: number[] = []
    for (let c = firstCol; c < targetCol; c++) sourceCols.push(c)
    const rows: string[][] = []
    const rowIndex: number[] = []
    const examples: Array<{ row: number; output: string }> = []
    for (let r = top; r <= bottom; r++) {
      rows.push(sourceCols.map((c) => getCellText(sheet, r, c)))
      rowIndex.push(r)
      const tv = getCellText(sheet, r, targetCol)
      if (tv.trim() !== '') examples.push({ row: rows.length - 1, output: tv })
    }
    if (!examples.length) return false
    const result = inferFlashFill(rows, examples)
    if (!result) return false
    const jobs = result.outputs
      .filter((o) => getCellText(sheet, rowIndex[o.row], targetCol).trim() === '')
      .map((o) => ({ row: rowIndex[o.row], col: targetCol, value: o.value as CellValue }))
    if (!jobs.length) return false
    const ok = this.edit.setCellsBatch(jobs)
    if (ok) this.render()
    return ok
  }
  /** 文本↔数值转换(WPS「转换」):text→数值把可解析的文本串改成数字(单次撤销);数值→文本设文本格式。需 editable。 */
  convertSelection(mode: 'text-to-number' | 'number-to-text'): boolean {
    const sel = this.getSelection()
    const sheet = this.sheet
    if (!this.editCfg.editable || !sel || !sheet) return false
    if (mode === 'number-to-text') return this.setSelectionNumberFormat('@')
    const cells: { row: number; col: number; value: CellValue }[] = []
    for (let row = sel.top; row <= sel.bottom; row++) {
      for (let col = sel.left; col <= sel.right; col++) {
        const v = getCellValue(sheet, row, col)
        if (typeof v === 'string' && v.trim() !== '' && !isNaN(Number(v.trim()))) {
          cells.push({ row, col, value: Number(v.trim()) })
        }
      }
    }
    return cells.length ? this.edit.setCellsBatch(cells) : false
  }
  /**
   * 套用表格样式(表头强调 + 隔行底纹 + 边框),一次单次撤销。需 editable + 选区。
   * preset:`<颜色>-<深浅>`(如 `blue-medium`;颜色 green/blue/orange/red/purple/teal/gray,深浅 light/medium/dark);
   * 兼容旧值 `green`/`blue`/`plain`。
   */
  applyTableStyle(preset: string = 'green'): boolean {
    const sel = this.getSelection()
    if (!this.editCfg.editable || !sel) return false
    const theme = resolveTableStyle(preset)
    const bd: BorderEdge = { style: 'thin', color: theme.border }
    const all: { row: number; col: number }[] = []
    const header: { row: number; col: number }[] = []
    const band: { row: number; col: number }[] = []
    for (let r = sel.top; r <= sel.bottom; r++) {
      for (let c = sel.left; c <= sel.right; c++) {
        all.push({ row: r, col: c })
        if (r === sel.top) header.push({ row: r, col: c })
        else if ((r - sel.top) % 2 === 0) band.push({ row: r, col: c })
      }
    }
    return this.edit.setStyleRegions([
      { cells: all, patch: { borders: { top: bd, bottom: bd, left: bd, right: bd } } },
      { cells: header, patch: { font: { bold: true, color: theme.ht }, fill: { type: 'solid', fgColor: theme.h }, hAlign: 'center' } },
      { cells: band, patch: { fill: { type: 'solid', fgColor: theme.b } } },
    ])
  }
  // ===== 页面设置(1.16.0 页面选项卡,需 editable)=====
  /** 读当前表页面设置(缺省空对象)。 */
  getPageSetup(): PageSetupModel {
    return this.sheet?.pageSetup ?? {}
  }
  /** 改页面设置(整体替换,单次撤销)。 */
  setPageSetup(ps: PageSetupModel): boolean {
    if (!this.editCfg.editable) return false
    const ok = this.edit.setPageConfig({ pageSetup: ps })
    if (ok) this.render()
    return ok
  }
  /** 改分页符(整体替换,单次撤销)。 */
  setPageBreaks(rows: number[], cols: number[]): boolean {
    if (!this.editCfg.editable) return false
    const ok = this.edit.setPageConfig({ pageBreaks: { rows, cols } })
    if (ok) this.render()
    return ok
  }
  /** 把当前选区设为打印区域。 */
  setPrintAreaFromSelection(): boolean {
    const sel = this.getSelection()
    if (!this.editCfg.editable || !sel) return false
    const ps = { ...(this.sheet?.pageSetup ?? {}), printArea: { ...sel } }
    return this.setPageSetup(ps)
  }
  /** 在活动行/列切换分页符(有则删,无则加)。 */
  togglePageBreakAt(kind: 'row' | 'col'): boolean {
    const a = this.selActive
    if (!this.editCfg.editable || !a) return false
    const pb = this.sheet?.pageBreaks ?? { rows: [], cols: [] }
    const rows = [...(pb.rows ?? [])]
    const cols = [...(pb.cols ?? [])]
    if (kind === 'row') { const i = rows.indexOf(a.row); if (i >= 0) rows.splice(i, 1); else rows.push(a.row) }
    else { const i = cols.indexOf(a.col); if (i >= 0) cols.splice(i, 1); else cols.push(a.col) }
    return this.setPageBreaks(rows, cols)
  }
  /** 清所有分页符。 */
  clearPageBreaks(): boolean {
    if (!this.editCfg.editable) return false
    return this.setPageBreaks([], [])
  }
  /** 打开页面设置对话框。 */
  openPageSetupDialog(): boolean {
    if (!this.editCfg.editable || !this.sheet) return false
    this.pageSetupDialog.show({
      current: this.sheet.pageSetup ?? {},
      hasSelection: !!this.getSelection(),
      onApply: (ps) => { this.setPageSetup(ps) },
      onPrintAreaFromSelection: () => this.setPrintAreaFromSelection(),
    })
    return true
  }
  // ===== 背景 / 水印(1.16.0)=====
  getBackground(): SheetBackground | undefined { return this.sheet?.background }
  getWatermark(): WatermarkModel | undefined { return this.sheet?.watermark }
  /** 设/清工作表背景图(undefined=清);需 editable。导出经 zip 注入 sheet <picture>。 */
  setBackground(bg: SheetBackground | undefined): boolean {
    if (!this.editCfg.editable) return false
    const ok = this.edit.setPageConfig({ background: bg })
    if (ok) this.render()
    return ok
  }
  /** 设/清文字水印(undefined=清);需 editable。仅屏幕显示。 */
  setWatermark(wm: WatermarkModel | undefined): boolean {
    if (!this.editCfg.editable) return false
    const ok = this.edit.setPageConfig({ watermark: wm })
    if (ok) this.render()
    return ok
  }
  /** 打开背景/水印对话框。 */
  openBackgroundDialog(): boolean {
    if (!this.editCfg.editable || !this.sheet) return false
    this.backgroundDialog.show({
      background: this.sheet.background,
      watermark: this.sheet.watermark,
      onApplyBackground: (bg) => this.setBackground(bg),
      onApplyWatermark: (wm) => this.setWatermark(wm),
    })
    return true
  }
  /** 求和/统计(WPS 求和 ▾):把 =FN(选区) 写到选区正下方(单行时右侧)的格。需 editable。 */
  autoSumSelection(fn: 'sum' | 'average' | 'count' | 'max' | 'min' = 'sum'): boolean {
    const sel = this.getSelection()
    if (!this.editCfg.editable || !sel) return false
    const a1 = (r: number, c: number) => `${colLabel(c)}${r + 1}`
    const range = `${a1(sel.top, sel.left)}:${a1(sel.bottom, sel.right)}`
    const FN = { sum: 'SUM', average: 'AVERAGE', count: 'COUNT', max: 'MAX', min: 'MIN' }[fn]
    const tr = sel.bottom > sel.top ? sel.bottom + 1 : sel.top
    const tc = sel.bottom > sel.top ? sel.left : sel.right + 1
    return this.editCell(tr, tc, `=${FN}(${range})`)
  }
  // ---- 公式选项卡:插入函数对话框 + 计算 ----
  /** 预览一条公式串的结果(读模型已提交值,内置引擎无副作用求值;供插入函数对话框实时预览)。 */
  private previewFormula(formula: string): string {
    try {
      const ast = parseFormula(formula)
      const wb = this.workbook
      const cur = this.sheet
      const resolver: RefResolver = {
        getCell: (sheetName, row, col) => {
          const sheet = sheetName == null ? cur : wb?.sheets.find((s) => (s.name || '') === sheetName) ?? null
          const cell = sheet?.cells.get(cellKey(row, col))
          if (!cell || cell.type === 'empty') return null
          const raw = cell.raw
          return typeof raw === 'number' || typeof raw === 'string' || typeof raw === 'boolean' ? raw : null
        },
      }
      const v = scalarOf(evalAst(ast, resolver))
      if (isErr(v)) return v.code
      if (v === null) return ''
      if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE'
      return String(v)
    } catch {
      return '#ERROR'
    }
  }
  /** 打开「插入函数」对话框(presetName 直接定位某函数);确定 → 插入活动格。需 editable。 */
  openInsertFunctionDialog(presetName?: string): boolean {
    if (!this.editCfg.editable) return false
    const a = this.selActive ?? { row: 0, col: 0 }
    this.insertFnDialog.show({
      presetName,
      preview: (f) => this.previewFormula(f),
      onInsert: (formula) => { this.editCell(a.row, a.col, formula); this.selectCell(a.row, a.col) },
    })
    return true
  }
  /** 全量重算(公式选项卡「重算工作簿」)。未开重算/引擎未就绪 → false。 */
  recalcAll(): boolean {
    const ok = this.edit.recalcAll()
    if (ok) this.render()
    return ok
  }
  /** 只重算当前工作表(「计算工作表」)。 */
  recalcActiveSheet(): boolean {
    const ok = this.edit.recalcActiveSheet()
    if (ok) this.render()
    return ok
  }
  /** 计算模式(「计算选项」自动/手动)。 */
  getCalcMode(): 'auto' | 'manual' { return this.edit.getCalcMode() }
  setCalcMode(mode: 'auto' | 'manual'): void { this.edit.setCalcMode(mode) }

  // ---- 数据选项卡:重新应用筛选 / 数据有效性 / 删除重复 / 文本分列 ----
  /** 当前选区;无选区则退化为活动格 1×1。 */
  private selectionOrActive(): MergeRange | null {
    const sel = this.getSelection()
    if (sel) return sel
    const a = this.selActive
    return a ? { top: a.row, left: a.col, bottom: a.row, right: a.col } : null
  }
  /** 重新应用当前筛选(数据变更后手动重跑)。 */
  reapplyFilters(): boolean {
    if (!this.sheet?.autoFilterRange) return false
    this.applyFilters()
    this.render()
    return true
  }
  /** 打开数据有效性对话框(取选区当 range;presetType='list' 供「下拉列表」直达)。需 editable。 */
  openDataValidationDialog(presetType?: DataValidationRule['type']): boolean {
    const sel = this.selectionOrActive()
    if (!this.editCfg.editable || !sel || !this.sheet) return false
    const a = this.selActive ?? { row: sel.top, col: sel.left }
    const current = findValidationRuleAt(this.sheet, a.row, a.col) ?? null
    this.dvDialog.show({
      presetType,
      current,
      onApply: (rule) => this.setDataValidation(rule, sel),
    })
    return true
  }
  /** 设/清区域数据有效性(rule=null 清除;range 缺省用当前选区)。 */
  setDataValidation(rule: Omit<DataValidationRule, 'range'> | null, range?: MergeRange): boolean {
    const rg = range ?? this.getSelection()
    if (!rg) return false
    const full = rule ? ({ ...rule, range: { ...rg } } as DataValidationRule) : null
    const ok = this.edit.setDataValidation(full, rg)
    if (ok) this.render()
    return ok
  }
  /** 打开删除重复项对话框(选区各列 + 表头标签)。需 editable。 */
  openRemoveDuplicatesDialog(): boolean {
    const sel = this.selectionOrActive()
    if (!this.editCfg.editable || !sel || !this.sheet) return false
    const sheet = this.sheet
    const columns = []
    for (let c = sel.left; c <= sel.right; c++) {
      const head = getCellText(sheet, sel.top, c, this.workbook?.date1904 ?? false).trim()
      columns.push({ index: c, label: head || `列 ${colLabel(c)}` })
    }
    this.removeDupDialog.show({
      columns,
      onApply: (keyCols, hasHeader) => {
        this.edit.removeDuplicates(sel, keyCols, hasHeader)
        this.refreshContentSize(); this.render()
      },
    })
    return true
  }
  /** 打开文本分列对话框(按分隔符拆当前选区单列)。需 editable。 */
  openTextToColumnsDialog(): boolean {
    const sel = this.selectionOrActive()
    if (!this.editCfg.editable || !sel) return false
    this.t2cDialog.show({
      onApply: (delimiter) => { this.edit.textToColumns(sel, delimiter); this.render() },
    })
    return true
  }
  // ===== 审阅选项卡:批注导航/显示 + 单元格锁定 + 工作表/工作簿保护(1.16.0)=====

  /** 全表是否有任意批注(工具禁用态用)。 */
  hasAnyComment(): boolean {
    if (!this.sheet) return false
    for (const c of this.sheet.cells.values()) if (c.comment) return true
    return false
  }
  /** 活动格是否有批注(「删除批注」禁用态)。 */
  activeHasComment(): boolean {
    const a = this.selActive
    return !!(a && this.getCellComment(a.row, a.col))
  }
  /** 删除活动格批注(审阅「删除批注」)。 */
  deleteActiveComment(): boolean {
    const a = this.selActive
    if (!a) return false
    return this.setCellComment(a.row, a.col, '')
  }
  /** 跳到上一条/下一条批注(审阅「上一条/下一条」);按行列顺序循环,移动选区并滚动可见。 */
  gotoComment(dir: 1 | -1): boolean {
    if (!this.sheet) return false
    const commented: { row: number; col: number }[] = []
    for (const c of this.sheet.cells.values()) if (c.comment) commented.push({ row: c.row, col: c.col })
    if (!commented.length) return false
    commented.sort((a, b) => (a.row - b.row) || (a.col - b.col))
    const a = this.selActive
    let idx = -1
    if (a) idx = commented.findIndex((p) => p.row === a.row && p.col === a.col)
    let next: { row: number; col: number }
    if (idx < 0) next = dir > 0 ? commented[0] : commented[commented.length - 1]
    else next = commented[(idx + dir + commented.length) % commented.length]
    this.selectCell(next.row, next.col)
    return true
  }
  /** 切换「显示批注」常驻小黄框(审阅「显示」)。 */
  toggleShowAllComments(): boolean {
    this.showAllCommentsOn = !this.showAllCommentsOn
    this.renderer?.setShowAllComments(this.showAllCommentsOn)
    this.render()
    this.hooks.onSelectionChange() // 工具栏 active 态刷新
    return this.showAllCommentsOn
  }
  isShowAllComments(): boolean { return this.showAllCommentsOn }
  private showAllCommentsOn = false

  // ---- 单元格锁定(审阅「锁定单元格」)----
  /** 选区(或活动格)是否全部锁定(工具 active 态:缺省锁定 → 未显式解锁即锁定)。 */
  isSelectionLocked(): boolean {
    const sel = this.selectionOrActive()
    const sheet = this.sheet
    if (!sel || !sheet) return true
    for (let r = sel.top; r <= sel.bottom; r++)
      for (let c = sel.left; c <= sel.right; c++)
        if (isCellLocked(sheet, r, c) === false) return false
    return true
  }
  /** 切换选区锁定态(全锁 → 解锁;否则 → 全锁)。需 editable。单次撤销。 */
  toggleCellLock(): boolean {
    const sel = this.selectionOrActive()
    if (!this.editCfg.editable || !sel) return false
    const lock = !this.isSelectionLocked()
    const ok = this.edit.setCellsLocked(sel, lock)
    if (ok) { this.render(); this.hooks.onSelectionChange() }
    return ok
  }

  // ---- 工作表保护(审阅「保护工作表」)----
  isSheetProtected(): boolean { return !!this.sheet?.sheetProtection?.protected }
  /** 打开保护/撤销工作表对话框(已保护 → 撤销流程;否则 → 保护对话框)。需 editable。 */
  openProtectSheetDialog(): boolean {
    if (!this.editCfg.editable || !this.sheet) return false
    const prot = this.sheet.sheetProtection
    if (prot?.protected) {
      this.protectSheetDialog.show({
        mode: 'unprotect',
        hasPassword: !!prot.password,
        onUnprotect: (typed) => {
          if (prot.password && typed !== prot.password) { this.validationPrompt.showError('warning', '密码不正确,无法撤销保护。'); return }
          this.edit.setSheetProtection(null)
          this.render()
        },
      })
    } else {
      this.protectSheetDialog.show({
        mode: 'protect',
        onApply: ({ password, allow }) => {
          this.edit.setSheetProtection({ protected: true, ...(password ? { password } : {}), allow })
          this.render()
        },
      })
    }
    return true
  }

  // ---- 允许编辑区域(审阅「允许编辑区域」)----
  /** 打开允许编辑区域对话框。需 editable。 */
  openAllowEditRangesDialog(): boolean {
    if (!this.editCfg.editable || !this.sheet) return false
    const rows: AllowEditRangeRow[] = (this.sheet.protectedRanges ?? []).map((pr) => ({ name: pr.name, ref: this.rangeToRef(pr.range), ...(pr.password ? { password: pr.password } : {}) }))
    const sel = this.selectionOrActive() ?? { top: 0, left: 0, bottom: 0, right: 0 }
    this.allowRangesDialog.show({
      ranges: rows,
      defaultRef: this.rangeToRef(sel),
      onApply: (list) => {
        const ranges: ProtectedRange[] = []
        for (const r of list) {
          const range = this.refToRange(r.ref)
          if (range) ranges.push({ name: r.name, range, ...(r.password ? { password: r.password } : {}) })
        }
        this.edit.setProtectedRanges(ranges)
        this.render()
      },
    })
    return true
  }
  /** MergeRange → "A1:C3"。 */
  private rangeToRef(r: MergeRange): string {
    return r.top === r.bottom && r.left === r.right ? `${colLabel(r.left)}${r.top + 1}` : `${colLabel(r.left)}${r.top + 1}:${colLabel(r.right)}${r.bottom + 1}`
  }
  /** "A1:C3"/"A1" → MergeRange(0-based);非法返 null。 */
  private refToRange(ref: string): MergeRange | null {
    const seg = ref.trim().split(/\s+/)[0]
    const m = /^([A-Za-z]+)(\d+)(?::([A-Za-z]+)(\d+))?$/.exec(seg)
    if (!m) return null
    const col = (s: string) => { let n = 0; for (const ch of s.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1 }
    const l = col(m[1]); const t = parseInt(m[2], 10) - 1
    const r = m[3] ? col(m[3]) : l; const b = m[4] ? parseInt(m[4], 10) - 1 : t
    return { top: Math.min(t, b), left: Math.min(l, r), bottom: Math.max(t, b), right: Math.max(l, r) }
  }

  // ---- 工作簿保护(审阅「保护工作簿」)----
  isWorkbookProtected(): boolean { return !!this.workbook?.protection?.lockStructure }
  /** 打开保护/撤销工作簿对话框。需 editable。 */
  openProtectWorkbookDialog(): boolean {
    if (!this.editCfg.editable || !this.workbook) return false
    const prot = this.workbook.protection
    if (prot?.lockStructure || prot?.lockWindows) {
      this.protectWbDialog.show({
        mode: 'unprotect',
        hasPassword: !!prot.password,
        onUnprotect: (typed) => {
          if (prot.password && typed !== prot.password) { this.validationPrompt.showError('warning', '密码不正确,无法撤销保护。'); return }
          this.edit.setWorkbookProtection(null)
          this.render()
        },
      })
    } else {
      this.protectWbDialog.show({
        mode: 'protect',
        onApply: ({ lockStructure, password }) => {
          this.edit.setWorkbookProtection({ lockStructure, ...(password ? { password } : {}) })
          this.render()
        },
      })
    }
    return true
  }
  /** 共享工作簿(审阅「共享工作簿」)—— 该特性已被 Excel/WPS 官方弃用,占位提示不实现。 */
  shareWorkbookNotice(): void {
    this.validationPrompt.showError('information', '「共享工作簿」是已被官方弃用的旧特性,本组件不提供该能力。')
  }

  // ===== 视图选项卡:编辑栏 / 行号列标 / 网格线 / 任务窗格(1.16.0)=====

  /** 网格线是否显示(视图「网格线」;跟随当前表 showGridLines)。 */
  isGridLinesVisible(): boolean { return this.sheet?.showGridLines !== false }
  /** 切换网格线显示(直接改当前表 showGridLines;非撤销,同 WPS 视图开关)。 */
  toggleGridLines(): boolean {
    if (!this.sheet) return false
    this.sheet.showGridLines = !this.isGridLinesVisible()
    this.render()
    this.hooks.onSelectionChange()
    return this.sheet.showGridLines
  }

  /** 行号列标是否显示(视图「行号列标」)。 */
  areHeadersVisible(): boolean { return this.renderer?.areHeadersVisible() ?? true }
  /** 切换行号列标显示(渲染器表头尺寸归 0 / 恢复;重建几何 + 刷内容尺寸;非撤销)。 */
  toggleHeaders(): boolean {
    const r = this.renderer
    if (!r) return false
    const on = !r.areHeadersVisible()
    r.setShowHeaders(on)
    this.refreshContentSize()
    if (this.sheet) void this.overlays.build(this.sheet, r, this.view)
    this.render()
    this.hooks.onSelectionChange()
    return on
  }

  /** 编辑栏是否显示(视图「编辑栏」;壳读此决定是否渲染公式栏)。 */
  isFormulaBarVisible(): boolean { return this.formulaBarVisible }
  /** 切换编辑栏显示(壳级 UI:改布尔 + 通知壳重渲)。 */
  toggleFormulaBar(): boolean {
    this.formulaBarVisible = !this.formulaBarVisible
    this.hooks.onSelectionChange() // 通知壳重算 v-if
    return this.formulaBarVisible
  }
  private formulaBarVisible = true

  /** 任务窗格是否打开(视图「任务窗格」)。 */
  isTaskPaneOpen(): boolean { return this.taskPane.isOpen() }
  /** 切换任务窗格(右停靠面板:工作表导航 + 选区统计 + 视图开关)。 */
  toggleTaskPane(): boolean {
    if (this.taskPane.isOpen()) { this.taskPane.close(); this.hooks.onSelectionChange(); return false }
    this.openTaskPane()
    return true
  }
  private openTaskPane(): void {
    this.taskPane.show({
      getData: () => this.buildTaskPaneData(),
      onToggle: (k) => {
        if (k === 'formulaBar') this.toggleFormulaBar()
        else if (k === 'headers') this.toggleHeaders()
        else if (k === 'gridlines') this.toggleGridLines()
        this.taskPane.refresh()
      },
      onClose: () => this.hooks.onSelectionChange(),
    })
    this.hooks.onSelectionChange()
  }
  /** 组装任务窗格数据(工作簿/表/选区/视图开关)。 */
  private buildTaskPaneData(): TaskPaneData {
    const sheets = this.workbook?.sheets.map((s) => s.name) ?? []
    const sel = this.getSelection()
    const stats = this.getSelectionStats()
    return {
      sheets,
      activeSheet: this.activeIndex,
      selectionRef: sel ? (sel.top === sel.bottom && sel.left === sel.right ? `${colLabel(sel.left)}${sel.top + 1}` : `${colLabel(sel.left)}${sel.top + 1}:${colLabel(sel.right)}${sel.bottom + 1}`) : '—',
      count: stats?.count ?? 0, sum: stats?.sum ?? 0, average: stats?.avg ?? 0, numCount: stats?.numCount ?? 0,
      formulaBar: this.isFormulaBarVisible(), headers: this.areHeadersVisible(), gridlines: this.isGridLinesVisible(),
    }
  }

  /** 隐藏/显示选区所在行(WPS 行和列 ▾)。非撤销(可再"显示"还原)。 */
  setSelectionRowsHidden(hidden: boolean): boolean {
    const sel = this.getSelection()
    const sheet = this.sheet
    if (!this.editCfg.editable || !sel || !sheet) return false
    for (let row = sel.top; row <= sel.bottom; row++) {
      const info = sheet.rows.get(row)
      if (info) info.hidden = hidden
      else if (hidden) sheet.rows.set(row, { height: sheet.defaultRowHeight, hidden: true })
    }
    this.renderer?.rebuildMetrics()
    this.refreshContentSize()
    this.render()
    return true
  }
  /** 隐藏/显示选区所在列。 */
  setSelectionColsHidden(hidden: boolean): boolean {
    const sel = this.getSelection()
    const sheet = this.sheet
    if (!this.editCfg.editable || !sel || !sheet) return false
    for (let col = sel.left; col <= sel.right; col++) {
      const info = sheet.columns.get(col)
      if (info) info.hidden = hidden
      else if (hidden) sheet.columns.set(col, { width: sheet.defaultColWidth, hidden: true })
    }
    this.renderer?.rebuildMetrics()
    this.refreshContentSize()
    this.render()
    return true
  }
  /** 最适合选区行高/列宽(WPS 行和列 ▾)。 */
  autoFitSelection(axis: 'row' | 'col'): boolean {
    const sel = this.getSelection()
    if (!this.editCfg.editable || !sel) return false
    return axis === 'col' ? this.autoFitColumns({ from: sel.left, to: sel.right }) > 0 : this.autoFitRows({ from: sel.top, to: sel.bottom }) > 0
  }
  /** 当前冻结态(工具栏 active 用)。 */
  getFreezeState(): { frozenRows: number; frozenCols: number } {
    return this.sheet?.freeze ?? { frozenRows: 0, frozenCols: 0 }
  }
  /**
   * 冻结(WPS 冻结 ▾):active=活动格(行+列)/ activeRow=只冻行到活动格 / activeCol=只冻列到活动格 /
   * header=智能识别表头 / firstRow=首行 / firstCol=首列 / none=取消。非撤销(同旧 toggle 行为)。
   */
  freezePanes(mode: 'active' | 'activeRow' | 'activeCol' | 'header' | 'firstRow' | 'firstCol' | 'none'): boolean {
    const sheet = this.sheet
    if (!sheet) return false
    const { fr, fc } = this.freezeCountsForMode(mode)
    this.renderer?.setFreezePreview(null); this.freezePreviewOn = false // 应用即清预览
    sheet.freeze = { frozenRows: fr, frozenCols: fc }
    this.renderer?.rebuildMetrics()
    this.refreshContentSize()
    this.render()
    return true
  }
  /** 各冻结模式 → {冻结行数 fr, 冻结列数 fc}(freezePanes 应用 / previewFreezeMode 预览共用)。 */
  private freezeCountsForMode(mode: 'active' | 'activeRow' | 'activeCol' | 'header' | 'firstRow' | 'firstCol' | 'none'): { fr: number; fc: number } {
    const a = this.selActive
    let fr = 0
    let fc = 0
    if (mode === 'firstRow') fr = 1
    else if (mode === 'firstCol') fc = 1
    else if (mode === 'active') { fr = a ? a.row : 1; fc = a ? a.col : 0 }
    else if (mode === 'activeRow') fr = a ? a.row : 1
    else if (mode === 'activeCol') fc = a ? a.col : 0
    else if (mode === 'header' && this.sheet) fr = detectHeaderFreezeRows(this.sheet)
    return { fr, fc }
  }
  private freezePreviewOn = false
  /** 悬停冻结菜单项时高亮"将冻结的区域"(灰底 + 分割线加重,对齐 WPS)。不改模型。 */
  previewFreezeMode(mode: 'active' | 'activeRow' | 'activeCol' | 'header' | 'firstRow' | 'firstCol' | 'none'): void {
    if (!this.sheet || !this.renderer) return
    const { fr, fc } = this.freezeCountsForMode(mode)
    const on = fr > 0 || fc > 0
    this.renderer.setFreezePreview(on ? { rows: fr, cols: fc } : null)
    this.freezePreviewOn = on
    this.render()
  }
  /** 清除冻结预览(菜单项移出 / 菜单关闭 / 网格交互时调);无预览时空操作不重渲。 */
  clearFreezePreview(): void {
    if (!this.renderer || !this.freezePreviewOn) return
    this.renderer.setFreezePreview(null)
    this.freezePreviewOn = false
    this.render()
  }
  /** 设选区水平对齐。 */
  setSelectionHAlign(h: HAlign): boolean {
    const sel = this.getSelection()
    return sel ? this.setStyle(sel, { hAlign: h }) : false
  }
  /** 设选区垂直对齐。 */
  setSelectionVAlign(v: VAlign): boolean {
    const sel = this.getSelection()
    return sel ? this.setStyle(sel, { vAlign: v }) : false
  }
  /** 增减选区缩进(下限 0)。 */
  adjustSelectionIndent(delta: number): boolean {
    const sel = this.getSelection()
    if (!sel) return false
    const cur = this.getSelectionAlignState().indent ?? 0
    return this.setStyle(sel, { indent: Math.max(0, cur + delta) })
  }
  /** 给选区加/清框线(WPS 全项):所有/无/外侧/上/下/左/右。单/外侧边用 setStyleRegions 精确到边界格,单次撤销。 */
  setSelectionBorders(kind: 'all' | 'none' | 'outer' | 'top' | 'bottom' | 'left' | 'right', color = '#000000'): boolean {
    const sel = this.getSelection()
    if (!this.editCfg.editable || !sel) return false
    const line: BorderEdge = { style: 'thin', color }
    const none: BorderEdge = { style: 'none', color: '#000000' }
    if (kind === 'all') return this.setStyle(sel, { borders: { top: line, bottom: line, left: line, right: line } })
    if (kind === 'none') return this.setStyle(sel, { borders: { top: none, bottom: none, left: none, right: none } })
    const cellsOf = (t: number, l: number, bt: number, r: number) => {
      const cs: { row: number; col: number }[] = []
      for (let row = t; row <= bt; row++) for (let col = l; col <= r; col++) cs.push({ row, col })
      return cs
    }
    const regions: { cells: { row: number; col: number }[]; patch: CellStyleOverride }[] = []
    if (kind === 'outer' || kind === 'top') regions.push({ cells: cellsOf(sel.top, sel.left, sel.top, sel.right), patch: { borders: { top: line } } })
    if (kind === 'outer' || kind === 'bottom') regions.push({ cells: cellsOf(sel.bottom, sel.left, sel.bottom, sel.right), patch: { borders: { bottom: line } } })
    if (kind === 'outer' || kind === 'left') regions.push({ cells: cellsOf(sel.top, sel.left, sel.bottom, sel.left), patch: { borders: { left: line } } })
    if (kind === 'outer' || kind === 'right') regions.push({ cells: cellsOf(sel.top, sel.right, sel.bottom, sel.right), patch: { borders: { right: line } } })
    return regions.length ? this.edit.setStyleRegions(regions) : false
  }
  /** 合并居中(WPS 合并居中):合并选区 + 锚点水平居中/垂直居中。 */
  mergeCenterSelection(): boolean {
    const sel = this.getSelection()
    if (!this.editCfg.editable || !sel) return false
    const ok = this.mergeCells(sel)
    if (ok) this.setStyle({ top: sel.top, left: sel.left, bottom: sel.top, right: sel.left }, { hAlign: 'center', vAlign: 'middle' })
    return ok
  }
  /** 清除(WPS 清除菜单):all=全部(删格)/ content=内容 / formats=格式 / comments=批注。单次撤销。 */
  clearSelectionCells(mode: 'all' | 'content' | 'formats' | 'comments'): boolean {
    const sel = this.getSelection()
    if (!this.editCfg.editable || !sel) return false
    if (mode === 'content') return this.clearRange(sel)
    if (mode === 'formats') return this.clearSelectionFormat()
    const ok = this.edit.clearCellsSnapshot(sel, mode) // 'all' | 'comments'
    if (ok) this.render()
    return ok
  }

  // ---- 图片编辑(E6;浮动/嵌入 增删移改) ----
  /** 读当前表全部图片锚点(克隆)。 */
  getImages(): ImageAnchor[] {
    return this.edit.getImages()
  }
  /** 加一张图(无 src 但有 bytes+mime 时自动生成 blob url);返回插入索引(失败 -1)。 */
  addImage(anchor: ImageAnchor): number {
    let a = anchor
    if (!a.src && a.bytes && a.mime) {
      a = { ...a, src: URL.createObjectURL(new Blob([a.bytes as BlobPart], { type: a.mime })) }
    }
    return this.edit.addImage(a)
  }
  /** 删一张图。 */
  removeImage(index: number): boolean {
    const ok = this.edit.removeImage(index)
    if (ok) this.afterImageStructChange() // 清选中 + 重建 overlay(移除的 <img> el)
    return ok
  }
  /** 图片增删/互转后:清选中态 + 重建 overlay(<img> el 随 sheet.images 增删)+ 重绘。 */
  private afterImageStructChange(): void {
    this.selectImage(-1)
    if (this.sheet && this.renderer) void this.overlays.build(this.sheet, this.renderer, this.view)
    this.render()
  }
  /** 移动图片(屏幕像素增量);editable 时入命令栈 + 发 image-change。 */
  moveImage(index: number, dxPx: number, dyPx: number): boolean {
    return this.editImageRect(index, (rect) => ({ ...rect, left: rect.left + dxPx, top: rect.top + dyPx }))
  }
  /** 缩放图片(目标屏幕像素宽高);editable 时入命令栈 + 发 image-change。 */
  resizeImage(index: number, widthPx: number, heightPx: number): boolean {
    return this.editImageRect(index, (rect) => ({ ...rect, width: Math.max(8, widthPx), height: Math.max(8, heightPx) }))
  }
  /** 设浮动图旋转角(顺时针度,自动归一 0~359);editable 时入命令栈 + 重绘。 */
  setImageRotation(index: number, deg: number): boolean {
    const img = this.sheet?.images[index]
    if (!this.editCfg.editable || !img) return false
    this.edit.ensureBaseline()
    const before = cloneImageAnchor(img)
    img.rotation = (((Math.round(deg) % 360) + 360) % 360) || undefined
    this.edit.recordImageEdit(index, before, cloneImageAnchor(img))
    this.render()
    return true
  }
  /** 在当前角度上增量旋转(+90 右转 / -90 左转);editable。 */
  rotateImage(index: number, deltaDeg: number): boolean {
    const img = this.sheet?.images[index]
    if (!img) return false
    return this.setImageRotation(index, (img.rotation || 0) + deltaDeg)
  }
  /** 设浮动图裁剪(各边 0~1 比例,undefined=清);editable 入命令栈。 */
  setImageCrop(index: number, crop: { l: number; t: number; r: number; b: number } | undefined): boolean {
    const img = this.sheet?.images[index]
    if (!this.editCfg.editable || !img) return false
    this.edit.ensureBaseline()
    const before = cloneImageAnchor(img)
    img.crop = crop && (crop.l || crop.t || crop.r || crop.b) ? { ...crop } : undefined
    this.edit.recordImageEdit(index, before, cloneImageAnchor(img))
    this.render()
    return true
  }
  /** 进入裁剪模式(拖控制点=裁剪);选中该图。需 editable。 */
  enterImageCrop(index: number): boolean {
    if (!this.editCfg.editable || !this.sheet?.images[index]) return false
    this.selectImage(index)
    this.cropModeIdx = index
    this.render()
    return true
  }
  /** 退出裁剪模式(保留已裁结果)。 */
  exitImageCrop(): void {
    if (this.cropModeIdx < 0) return
    this.cropModeIdx = -1
    this.render()
  }
  /** 把浮动图恢复为**初始物理尺寸**(像素÷DPI×96 + 上限,同插入时;锚点/位置不变);需 editable。 */
  async resetImageSize(index: number): Promise<boolean> {
    const img = this.sheet?.images[index]
    if (!this.editCfg.editable || !img?.src) return false
    const natural = await decodeImageSize(img.src)
    const dim = computeInsertSize(natural, img.bytes ? parseImageDpi(img.bytes, img.mime ?? '') : null)
    return this.resizeImage(index, dim.width, dim.height)
  }
  /** 浮动图右键菜单项(WPS 式:嵌入到单元格 / 预览 / 重置原图大小 / 删除)。 */
  private buildImageContextMenuItems(imgIdx: number): MenuItem[] {
    const img = this.sheet?.images[imgIdx]
    if (!img) return []
    const ext = img.mime?.split('/')[1] || 'png'
    return [
      { label: '图片嵌入到单元格', action: () => { this.convertImageToCellAuto(imgIdx) } },
      { label: '图片预览', action: () => { if (img.src) this.openImageLightbox(img.src, `image-${imgIdx + 1}.${ext}`, img.mime) } },
      {
        label: '图片旋转', children: [
          { label: '向右旋转 90°', action: () => { this.selectImage(imgIdx); this.rotateImage(imgIdx, 90) } },
          { label: '向左旋转 90°', action: () => { this.selectImage(imgIdx); this.rotateImage(imgIdx, -90) } },
          { label: '重置旋转', action: () => { this.selectImage(imgIdx); this.setImageRotation(imgIdx, 0) } },
        ],
      },
      {
        label: '图片裁剪', children: [
          { label: '进入裁剪(拖控制点裁剪,点空白/Esc 确认)', action: () => { this.enterImageCrop(imgIdx) } },
          { label: '重置裁剪', action: () => { this.selectImage(imgIdx); this.setImageCrop(imgIdx, undefined) } },
        ],
      },
      { label: '重置为原图大小', action: () => { void this.resetImageSize(imgIdx) } },
      { separator: true },
      { label: '删除图片', action: () => { this.removeImage(imgIdx) } },
    ]
  }

  // ---- WPS 单元格内嵌图(DISPIMG)⇄ 浮动图互转(第二期) ----
  /** 改 WPS 单元格内嵌图贴合方式(fill/contain/cover);即时重绘。 */
  setCellImageFit(fit: CellImageFit): void {
    this.rendererOpts = { ...this.rendererOpts, cellImageFit: fit }
    if (this.renderer?.setCellImageFit(fit)) this.render()
  }
  /** 读 WPS 单元格内嵌图登记表(克隆,id→{id,src,mime});无则空数组。 */
  getCellImages(): { id: string; src: string; mime?: string }[] {
    const reg = this.workbook?.cellImages
    if (!reg) return []
    return Array.from(reg.values(), (ci) => ({ id: ci.id, src: ci.src, mime: ci.mime }))
  }
  /** 某格是否内嵌图(DISPIMG)→ 返 {id,src,mime},否则 null(供点击放大判定)。 */
  getCellImageAt(row: number, col: number): { id: string; src: string; mime?: string } | null {
    const id = this.sheet?.cells.get(cellKey(row, col))?.dispImgId
    const ci = id ? this.workbook?.cellImages?.get(id) : undefined
    return ci ? { id: ci.id, src: ci.src, mime: ci.mime } : null
  }
  /** 开/关图片点击放大灯箱(默认开;只读模式单击图、编辑模式右键菜单触发)。 */
  setLightboxEnabled(b: boolean): void {
    this.lightboxEnabled = b
  }
  /** 打开图片放大灯箱(命令式;src = blob/data/http url)。 */
  openImageLightbox(src: string, fileName?: string, mime?: string): void {
    this.lightbox.show({ src, fileName, mime })
  }
  /** 一张浮动图视觉中心落在哪个单元格(用几何反推;无渲染器时回落锚点 from 格)。 */
  imageCellOf(index: number): { row: number; col: number } | null {
    const img = this.sheet?.images[index]
    if (!img) return null
    if (!this.renderer) return { row: img.from.row, col: img.from.col }
    const r = anchorRect(this.renderer.metrics, img)
    // 目标格取图片**左上角**所在格(= 图片锚定/插入所在格),对齐 WPS 内嵌图语义;
    // 旧版取中心会在图片跨格时嵌到中心格,让人误以为"嵌到了鼠标处而非图片处"。
    return {
      row: this.renderer.metrics.rowAt(r.top),
      col: this.renderer.metrics.colAt(r.left),
    }
  }
  /** 浮动图 → 单元格内嵌图(显式指定目标格);失败返 false。 */
  convertImageToCell(imageIndex: number, row: number, col: number): boolean {
    const ok = this.edit.convertImageToCell(imageIndex, row, col)
    if (ok) this.afterImageStructChange()
    return ok
  }
  /** 选区批量:把"中心格落在 range 内"的所有浮动图就近嵌入,聚合成单次 undo;返回成功嵌入张数。 */
  convertImagesInRangeToCell(range: MergeRange): number {
    const sheet = this.sheet
    if (!sheet) return 0
    const targets: { imageIndex: number; row: number; col: number }[] = []
    for (let i = 0; i < sheet.images.length; i++) {
      const at = this.imageCellOf(i)
      if (!at) continue
      if (at.row >= range.top && at.row <= range.bottom && at.col >= range.left && at.col <= range.right) {
        targets.push({ imageIndex: i, row: at.row, col: at.col })
      }
    }
    if (!targets.length) return 0
    return this.edit.convertImagesToCells(targets)
  }
  // applyTemplate(P3 旧版 placeholder + anchor 模型,2026-06-08 已删除)
  // 新语义"模板=样式捐赠者"由 core/template/style-overlay.ts 提供,壳层 (Vue/React) 用
  // applyStyleTemplate(dataWb, templateWb) 合成后再 loadModel 喂进来,不再走 controller 内 in-place 改造.
  /** 选区批量:把 range 内所有 DISPIMG 格拎成浮动图;聚合成单次 undo;返回成功转换张数。 */
  convertCellImagesInRangeToFloat(range: MergeRange, size?: { width: number; height: number }): number {
    const sheet = this.sheet
    if (!sheet) return 0
    const cells: { row: number; col: number; size?: { width: number; height: number } }[] = []
    for (let r = range.top; r <= range.bottom; r++) {
      for (let c = range.left; c <= range.right; c++) {
        const cell = sheet.cells.get(cellKey(r, c))
        if (cell?.dispImgId) cells.push({ row: r, col: c, size })
      }
    }
    if (!cells.length) return 0
    return this.edit.convertCellImagesToFloats(cells)
  }
  /** 浮动图 → 内嵌图(**就近**:图在哪格就嵌哪格,目标由几何反推);失败返 false。 */
  convertImageToCellAuto(imageIndex: number): boolean {
    const at = this.imageCellOf(imageIndex)
    if (!at) return false
    const ok = this.edit.convertImageToCell(imageIndex, at.row, at.col)
    if (ok) this.afterImageStructChange()
    return ok
  }
  /**
   * 批量把浮动图按"所在单元格"就近嵌入(整表 / 整列)。`col` 给定则只嵌中心落在该列的图。
   * 一次进撤销栈(单次 Ctrl+Z 全撤)。返回成功嵌入的张数。
   */
  convertAllImagesToCells(col?: number): number {
    const imgs = this.sheet?.images
    if (!imgs || !imgs.length) return 0
    const targets: { imageIndex: number; row: number; col: number }[] = []
    for (let i = 0; i < imgs.length; i++) {
      const at = this.imageCellOf(i)
      if (!at) continue
      if (col != null && at.col !== col) continue
      targets.push({ imageIndex: i, row: at.row, col: at.col })
    }
    return this.edit.convertImagesToCells(targets)
  }
  /** 单元格内嵌图 → 浮动图(把 row,col 的 DISPIMG 拎成浮动图);非内嵌图格返 false。 */
  convertCellImageToFloat(row: number, col: number, size?: { width: number; height: number }): boolean {
    return this.edit.convertCellImageToFloat(row, col, size)
  }
  // ---- 行列结构编辑(E7;增删行列) ----
  /** 在 at 处插入 count 行(原 at 行及之后下移)。 */
  insertRows(at: number, count = 1): boolean {
    return this.edit.insertRows(at, count)
  }
  /** 删除 [at, at+count) 行(与合并相交则警告,相交合并被移除)。 */
  deleteRows(at: number, count = 1): boolean {
    if (this.sheet && deleteIntersectsMerge(this.sheet, 'delete-rows', at, count))
      console.warn('[ooxml-preview] 删除行与合并单元格相交,相交的合并将被移除')
    return this.edit.deleteRows(at, count)
  }
  /** 在 at 处插入 count 列。 */
  insertCols(at: number, count = 1): boolean {
    return this.edit.insertCols(at, count)
  }
  /** 删除 [at, at+count) 列(与合并相交则警告)。 */
  deleteCols(at: number, count = 1): boolean {
    if (this.sheet && deleteIntersectsMerge(this.sheet, 'delete-cols', at, count))
      console.warn('[ooxml-preview] 删除列与合并单元格相交,相交的合并将被移除')
    return this.edit.deleteCols(at, count)
  }

  /** 移动/缩放公共路径:算当前矩形 → 变换 → setImageRect → 重定位 → 补登命令。 */
  private editImageRect(
    index: number,
    fn: (rect: { left: number; top: number; width: number; height: number }) => { left: number; top: number; width: number; height: number },
  ): boolean {
    if (!this.editCfg.editable || !this.sheet || !this.renderer) return false
    const img = this.sheet.images[index]
    if (!img) return false
    this.edit.ensureBaseline()
    const before = cloneImageAnchor(img)
    setImageRect(this.sheet, index, fn(anchorRect(this.renderer.metrics, img)), this.view.zoom)
    this.render()
    this.edit.recordImageEdit(index, before, cloneImageAnchor(this.sheet.images[index]))
    return true
  }
  undo(): void {
    this.edit.undo()
  }
  redo(): void {
    this.edit.redo()
  }
  canUndo(): boolean {
    return this.edit.canUndo()
  }
  canRedo(): boolean {
    return this.edit.canRedo()
  }
  getEditingCell(): { row: number; col: number } | null {
    return this.edit.getEditingCell()
  }
  getCellSnapshot(row: number, col: number): CellSnapshot | null {
    return this.edit.getCellSnapshot(row, col)
  }
  /** 单元格"全息体检":snapshot + 合并区 + 浮动图覆盖 + WPS 内嵌图 + 数据验证 + 条件格式命中 + 链接/批注。
   *  无 workbook / sheet / 越界返 null。详见 [src/core/model/inspect.ts](src/core/model/inspect.ts)。 */
  inspectCell(row: number, col: number): CellInspection | null {
    const sheet = this.sheet
    const wb = this.workbook
    if (!sheet || !wb) return null
    if (row < 0 || col < 0) return null
    return inspectCell(sheet, wb, row, col, wb.date1904)
  }

  // ---- 编辑器宿主(E2) ----
  /** 壳注入合并后的编辑器解析器(plugin.editor + prop.editor) */
  setEditorResolver(fn?: EditorResolver): void {
    this.editorResolver = fn
  }

  /**
   * 进入编辑:解析编辑器工厂(无自定义则用内置文本编辑器)→ 挂载。只读则不进入。
   * initialText 为打字进入时的起始字符。返回是否进入。
   */
  beginEdit(row: number, col: number, initialText?: string): boolean {
    if (!this.sheet || !this.workbook) return false
    // 合并单元格 → 编辑落到锚点(左上格),编辑框盖住整片合并区(像 WPS/Excel)
    const merge = this.renderer?.mergeAt(row, col) ?? null
    const ar = merge ? merge.top : row
    const ac = merge ? merge.left : col
    if (!this.isCellEditable(ar, ac)) return false
    const cell = this.sheet.cells.get(cellKey(ar, ac)) ?? null
    // 单元格内嵌图(DISPIMG)= 图片对象,不进文本编辑(双击/F2/输入即编辑三入口全挡在此);
    // 替换/删除走右键菜单或 Delete。否则内联编辑器会把 formula+dispImgId 重建丢弃、图消失。
    if (cell?.dispImgId) return false
    const factory = this.editorResolver?.(cell, { row: ar, col: ac }) ?? defaultCellEditor // E3:内置兜底
    const rect = merge ? this.rectOfRange(merge) : this.rectOf(ar, ac)
    const snapshot = this.edit.getCellSnapshot(ar, ac)
    if (!rect || !snapshot) return false
    const ctx: CellEditorContext = {
      snapshot,
      rect,
      sheet: this.sheet,
      workbook: this.workbook,
      permission: 'editable',
      initialText,
      commit: (v, move) => this.commitEdit(v, move),
      cancel: () => this.cancelEdit(),
    }
    const rectOverride = merge ? () => this.rectOfRange(merge) : undefined
    if (!this.editorHost.mount(ar, ac, factory, ctx, rectOverride)) return false
    this.edit.setEditing({ row: ar, col: ac })
    this.hooks.onEditEvent('edit-start', { cell: { row: ar, col: ac }, snapshot })
    return true
  }

  /**
   * 提交当前编辑(取值 → 命令栈 → 卸编辑器)。value 可为裸值或 {value,style}(样式 E5 起生效)。
   * move 指示提交后活动格移动(Enter→down / Tab→right)。
   */
  commitEdit(value: EditorCommitValue, move?: 'down' | 'right'): boolean {
    const editing = this.edit.getEditingCell()
    if (!editing) return false
    const wrapped = value !== null && typeof value === 'object' && !(value instanceof Date) && 'value' in value
    const val: CellValue = wrapped ? (value as { value: CellValue }).value : (value as CellValue)
    const style = wrapped ? (value as { style?: CellStyleOverride }).style : undefined
    // 空提交保护(对齐公式栏 commitActiveCellValue):裸值且与原可编辑串相同 → 不入命令栈,免污染 undo。
    const noop = !style && typeof val === 'string' && val === this.getCellEditString(editing.row, editing.col)
    if (!noop && !this.edit.editCell(editing.row, editing.col, val)) return false
    // E5:编辑器可返 { value, style } → 顺带套自定义编辑样式(要求 2 端到端)
    if (style) this.edit.setStyle({ top: editing.row, left: editing.col, bottom: editing.row, right: editing.col }, style)
    this.hooks.onEditEvent('edit-commit', { cell: editing, value: val })
    this.editorHost.unmount()
    this.edit.setEditing(null)
    // 提交后导航 + 让滚动容器重新拿焦点(以便继续键盘操作)
    const r = this.renderer
    if (move && r) {
      const nr = move === 'down' ? Math.min(editing.row + 1, r.metrics.rows - 1) : editing.row
      const nc = move === 'right' ? Math.min(editing.col + 1, r.metrics.cols - 1) : editing.col
      this.selectCell(nr, nc)
    }
    this.els.scroller.focus()
    return true
  }

  /** 取消当前编辑(不改模型) */
  cancelEdit(): void {
    if (!this.editorHost.isActive()) return
    this.editorHost.unmount()
    this.edit.setEditing(null)
  }

  /** 当前是否有活动编辑器 */
  isEditing(): boolean {
    return this.editorHost.isActive()
  }

  // ====================== 导出 / 打印(委托 WorkbookExporter) ======================

  exportImage(opts?: ImageExportOptions): Promise<Blob> {
    return this.exporter.exportImage(opts)
  }
  downloadImage(opts?: ImageExportOptions): Promise<void> {
    return this.exporter.downloadImage(opts)
  }
  exportPdf(opts?: PdfExportOptions): Promise<Blob> {
    return this.exporter.exportPdf(opts)
  }
  downloadPdf(opts?: PdfExportOptions): Promise<void> {
    return this.exporter.downloadPdf(opts)
  }
  print(opts?: PrintOptions): Promise<void> {
    return this.exporter.print(opts)
  }
  /** 打印预览:生成分页页图 → 弹全屏预览浮层(内含「打印」= 走 print(同 opts));无可导出表返 false。只读也可用。 */
  async openPrintPreview(opts?: PrintOptions): Promise<boolean> {
    const sheets = await this.exporter.buildPrintPages(opts ?? {})
    if (!sheets.length) return false
    this.printPreview.show({ sheets, onPrint: () => void this.exporter.print(opts) })
    return true
  }
  // ---- 数据导出(E8;委托 WorkbookExporter,一份数据层 → xlsx/json/csv) ----
  exportXlsx(opts?: XlsxExportOptions): Promise<Blob> {
    return this.exporter.exportXlsx(opts)
  }
  downloadXlsx(opts?: XlsxExportOptions): Promise<void> {
    return this.exporter.downloadXlsx(opts)
  }
  exportJson(opts?: SheetToJSONOptions): string {
    return this.exporter.exportJson(opts)
  }
  downloadJson(opts?: SheetToJSONOptions): void {
    this.exporter.downloadJson(opts)
  }
  exportCsv(opts?: { target?: number; format?: boolean }): string {
    return this.exporter.exportCsv(opts)
  }
  downloadCsv(opts?: { target?: number; format?: boolean }): void {
    this.exporter.downloadCsv(opts)
  }
}

// ---- 命中区域 ----
type Hit =
  | { region: 'cell'; row: number; col: number }
  | { region: 'row'; row: number }
  | { region: 'col'; col: number }
  | { region: 'corner' }
  | { region: 'none' }

function cellRange(c: Cell): MergeRange {
  return { top: c.row, left: c.col, bottom: c.row, right: c.col }
}
function colLabel(col: number): string {
  let n = col + 1
  let s = ''
  while (n > 0) {
    const r = (n - 1) % 26
    s = String.fromCharCode(65 + r) + s
    n = Math.floor((n - 1) / 26)
  }
  return s
}

function parseCellRef(ref: string): Cell | null {
  const m = /^\s*([A-Za-z]+)([1-9]\d*)\s*$/.exec(ref)
  if (!m) return null
  let col = 0
  for (const ch of m[1].toUpperCase()) col = col * 26 + ch.charCodeAt(0) - 64
  const row = Number(m[2]) - 1
  col -= 1
  return row >= 0 && row < MAX_GRID_ROWS && col >= 0 && col < MAX_GRID_COLS ? { row, col } : null
}

function pivotNumber(raw: CellModel['raw'] | undefined): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw
  if (typeof raw === 'string') {
    const n = Number(raw.replace(/,/g, '').trim())
    if (Number.isFinite(n)) return n
  }
  return null
}

function keyFor(sheet: SheetModel, row: number, cols: number[]): string {
  if (!cols.length) return ''
  return cols.map((col) => {
    const raw = sheet.cells.get(cellKey(row, col))?.raw
    return raw == null || String(raw).trim() === '' ? '(空白)' : String(raw)
  }).join(' / ')
}

function uniqueSorted(values: string[]): string[] {
  return [...new Set(values)].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
}

function pivotFilterValues(sheet: SheetModel, sel: MergeRange, fields: PivotFieldOption[]): Record<number, string[]> {
  const out: Record<number, string[]> = {}
  for (const field of fields) {
    const values: string[] = []
    for (let row = sel.top + 1; row <= sel.bottom; row++) {
      const raw = sheet.cells.get(cellKey(row, field.index))?.raw
      if (raw != null && String(raw).trim() !== '') values.push(String(raw))
    }
    out[field.index] = uniqueSorted(values)
  }
  return out
}

function normalizePivotLayout(layout: Partial<PivotTableLayout> | undefined, rowField: number, valueField: number): PivotTableLayout {
  return {
    filters: layout?.filters?.map((rule) => ({ ...rule, values: rule.values?.slice() })) ?? [],
    columns: layout?.columns?.slice() ?? [],
    rows: layout?.rows?.length ? layout.rows.slice() : [rowField],
    values: layout?.values?.length ? layout.values.map((rule) => ({ ...rule })) : [{ field: valueField, summary: 'sum' }],
  }
}

function clonePivotLayout(layout: PivotTableLayout): PivotTableLayout {
  return {
    filters: layout.filters.map((rule) => ({ ...rule, values: rule.values?.slice() })),
    columns: layout.columns.slice(),
    rows: layout.rows.slice(),
    values: layout.values.map((rule) => ({ ...rule })),
  }
}

/** 一行是否通过所有筛选规则(WPS 语义:all 不过滤 / non-empty 去空 / equals 单值 / include 多选包含)。 */
function pivotRowKept(sheet: SheetModel, row: number, filters: PivotFilterRule[]): boolean {
  for (const rule of filters) {
    const raw = sheet.cells.get(cellKey(row, rule.field))?.raw
    const value = raw == null || String(raw).trim() === '' ? '' : String(raw)
    if (rule.mode === 'non-empty' && !value) return false
    if (rule.mode === 'equals' && value !== (rule.value ?? '')) return false
    if (rule.mode === 'include' && rule.values && rule.values.length && !rule.values.includes(value)) return false
  }
  return true
}

function createPivotSheet(wb: WorkbookModel): SheetModel {
  const base = 'PivotTable'
  const used = new Set(wb.sheets.map((s) => s.name))
  let name = base
  let n = 1
  while (used.has(name)) name = `${base}${++n}`
  const sheet: SheetModel = {
    name,
    index: wb.sheets.length,
    state: 'visible',
    dimension: { rows: 0, cols: 0 },
    cells: new Map(),
    styles: [defaultPivotStyle()],
    merges: [],
    columns: new Map(),
    rows: new Map(),
    defaultColWidth: 80,
    defaultRowHeight: 24,
    freeze: { frozenRows: 0, frozenCols: 0 },
    conditional: [],
    dataValidations: [],
    images: [],
    charts: [],
    shapes: [],
    sparklines: [],
    pivotTables: [],
    showGridLines: true,
  }
  wb.sheets.push(sheet)
  return sheet
}

function defaultPivotStyle(): CellStyle {
  return {
    font: { name: 'Calibri', size: 11, bold: false, italic: false, underline: false, strike: false, color: '#000000' },
    fill: { type: 'none' },
    borders: {},
    hAlign: 'general',
    vAlign: 'bottom',
    wrapText: false,
    shrinkToFit: false,
    textRotation: 0,
    indent: 0,
    numFmt: 'General',
  }
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** 剪贴板文本 → 2D 网格(行用换行、列用制表符;去掉末尾换行)。空文本 → []。 */
function parseClipboardGrid(text: string): string[][] {
  if (!text) return []
  let t = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
  if (t.endsWith('\n')) t = t.slice(0, -1)
  if (t === '') return []
  return t.split('\n').map((line) => line.split('\t'))
}

/** 排序用:空值判定(null / 空串 / undefined) */
export function isBlankValue(v: CellModel['raw']): boolean {
  return v === null || v === undefined || v === ''
}

/**
 * 排序用:非空值比较(升序基准,返回 -1/0/1)。
 * 类型序:数字/日期 < 文本 < 布尔;同类型内数值比大小、文本按自然顺序(中文/数字混排)。
 */
export function compareCellValues(a: CellModel['raw'], b: CellModel['raw']): number {
  const ra = typeRank(a)
  const rb = typeRank(b)
  if (ra !== rb) return ra - rb
  if (ra === 0) {
    const na = toNumber(a)
    const nb = toNumber(b)
    return na < nb ? -1 : na > nb ? 1 : 0
  }
  if (ra === 2) return (a ? 1 : 0) - (b ? 1 : 0)
  return String(a).localeCompare(String(b), undefined, { numeric: true })
}

type PivotAcc = { sum: number; count: number; max: number | null; min: number | null }

function emptyPivotAcc(): PivotAcc {
  return { sum: 0, count: 0, max: null, min: null }
}

function addPivotAcc(acc: PivotAcc, numeric: number | null, raw: CellModel['raw'] | undefined): void {
  if (numeric != null) {
    acc.sum += numeric
    acc.count++
    acc.max = acc.max == null ? numeric : Math.max(acc.max, numeric)
    acc.min = acc.min == null ? numeric : Math.min(acc.min, numeric)
  } else if (raw != null && String(raw).trim()) {
    acc.count++
  }
}

function mergePivotAcc(target: PivotAcc, source: PivotAcc): void {
  target.sum += source.sum
  target.count += source.count
  if (source.max != null) target.max = target.max == null ? source.max : Math.max(target.max, source.max)
  if (source.min != null) target.min = target.min == null ? source.min : Math.min(target.min, source.min)
}

function resolvePivotAcc(acc: PivotAcc, summary: PivotSummary): number {
  if (summary === 'count') return acc.count
  if (summary === 'avg') return acc.count ? acc.sum / acc.count : 0
  if (summary === 'max') return acc.max ?? 0
  if (summary === 'min') return acc.min ?? 0
  return acc.sum
}

function pivotSummaryLabel(summary: PivotSummary): string {
  const labels: Record<PivotSummary, string> = { sum: '求和项', count: '计数项', avg: '平均值', max: '最大值', min: '最小值' }
  return labels[summary]
}

function typeRank(v: CellModel['raw']): number {
  if (typeof v === 'number' || v instanceof Date) return 0
  if (typeof v === 'boolean') return 2
  return 1
}
function toNumber(v: CellModel['raw']): number {
  return v instanceof Date ? v.getTime() : typeof v === 'number' ? v : Number(v)
}

/** Ctrl+方向: 跳到数据块边界(Excel 行为) */
function jumpEdge(
  r: CanvasRenderer,
  row: number,
  col: number,
  dr: number,
  dc: number,
): { row: number; col: number } {
  const maxRow = r.metrics.rows - 1
  const maxCol = r.metrics.cols - 1
  const inB = (rr: number, cc: number) => rr >= 0 && rr <= maxRow && cc >= 0 && cc <= maxCol
  const filled = (rr: number, cc: number) => r.cellText(rr, cc) !== ''
  let nr = row + dr
  let nc = col + dc
  if (!inB(nr, nc)) return { row, col }
  if (filled(row, col) && filled(nr, nc)) {
    // 沿填充块走到块尾
    while (inB(nr + dr, nc + dc) && filled(nr + dr, nc + dc)) {
      nr += dr
      nc += dc
    }
  } else {
    // 跳过空白到下一个填充(或边界)
    while (inB(nr, nc) && !filled(nr, nc)) {
      if (!inB(nr + dr, nc + dc)) break
      nr += dr
      nc += dc
    }
  }
  return { row: nr, col: nc }
}
