/**
 * 框架无关 core 入口(供 'ooxml-excel-editor/core' 及 Vue / React 壳复用)。
 * 这里只暴露引擎 + 解析 + 数据 + 类型,零框架依赖 —— Vue/React 各自的壳在上层包。
 */

// ---- 解析 / 加载 / 收尾 ----
export { parseWorkbook } from './parser'
export { openWorkbook } from './open' // 一行门面: loadArrayBuffer + parseWorkbook(Node/浏览器通用)
export { loadArrayBuffer } from './loader'
export type { ExcelSource } from './loader'
export { detectFormat, finalizeImages, friendlyError, revokeImages } from './finalize'
export type { ParseProgress } from './progress'
// 从数据(2D 数组 / 对象数组)直建模型 —— 配合 workbookToXlsxBytes 可在纯 Node 从零生成 .xlsx
export { jsonToWorkbook, isWorkbookModel } from './loader-json'
export type { JsonInput, JsonLoadOptions } from './loader-json'

// ---- 中间数据模型 + 读数据 API ----
export {
  cellDisplayText,
  getCell,
  getCellValue,
  getCellStyle,
  getCellText,
  getSheetData,
  getRangeData,
  sheetToJSON,
  getWorkbookJSON,
} from './model/data-access'
export type { CellValue, ReadOptions, SheetToJSONOptions } from './model/data-access'
export { estimateWorkbookBytes, formatBytes, readHeapUsed } from './model/size-estimate'
export { cellKey, makeDefaultStyle } from './model/types'
export type {
  WorkbookModel,
  SheetModel,
  CellModel,
  CellStyle,
  MergeRange,
  ConditionalRule,
  ChartSpec,
  ImageAnchor,
  EmbeddedAttachment,
  ShapeSpec,
  Sparkline,
  PivotTableModel,
  PivotButton,
  PivotTableLayout,
  PivotFilterRule,
  PivotValueRule,
  PivotSummary,
  PivotFilterMode,
  CssColor,
  TransformModelFn,
  CellStyleFn,
  CellStyleOverride,
  CellStyleCtx,
  DataValidationRule,
} from './model/types'

// ---- 渲染引擎 / 控制器 / 叠加层 ----
export { CanvasRenderer } from './render/canvas-renderer'
export type { ViewState, RendererOptions } from './render/canvas-renderer'
export { ViewerController } from './viewer/controller'
export type {
  Cell,
  TooltipState,
  FindState,
  ViewerControllerEls,
  ViewerControllerHooks,
} from './viewer/controller'
export { OverlayManager } from './viewer/overlay-manager'
export type { OverlayQuads } from './viewer/overlay-manager'
export { PluginOverlayHost } from './viewer/plugin-overlay'

// ---- 编辑(配置 + 只读判定 + 写数据层 + 命令栈 + 快照;E0/E1) ----
export { resolveEditable } from './edit/permissions'
export type { EditConfig, EditPermission } from './edit/types'
export type { PasteBehavior } from './edit/paste-behavior'
export { DEFAULT_PASTE_BEHAVIOR, PASTE_PRESET_VALUES_ONLY, resolvePasteBehavior } from './edit/paste-behavior'
export type { FlashPart, FlashProgram } from './edit/flash-fill'
export { synthesizeFlashFill, applyFlashProgram, inferFlashFill } from './edit/flash-fill'
export { EditController } from './edit/edit-controller'
export type {
  EditControllerHost,
  EditEventName,
  EditSource,
  CellChangePayload,
  DimChangePayload,
  DirtyChangePayload,
  ImageChangePayload,
  StructChangePayload,
} from './edit/edit-controller'
export { isDimCommand, isImageCommand, isStructCommand } from './edit/commands'
export type { EditCommand, CellPos, DimAxis } from './edit/commands'
export {
  insertRows,
  deleteRows,
  insertCols,
  deleteCols,
  captureStructure,
  restoreStructure,
  deleteIntersectsMerge,
} from './model/structure'
export type { StructOp, StructSnapshot } from './model/structure'
// ---- 数据导出(E8;一份数据层 → xlsx/json/csv) ----
export { toCsv, toWorkbookJson } from './export/data-export'
export { workbookToXlsxBlob, workbookToXlsxBytes } from './export/xlsx-writer'
export type { XlsxExportOptions } from './export/xlsx-writer'
export { buildCellSnapshot, cloneCell } from './model/snapshot'
export type { CellSnapshot } from './model/snapshot'
export {
  setCellValue,
  clearCell,
  setRangeValues,
  restoreCell,
  internStyle,
  setColumnWidth,
  setRowHeight,
  restoreDimension,
  applyStyleOverride,
  mergeStyleOverride,
  addImage,
  removeImage,
  setImageRect,
  cloneImageAnchor,
} from './model/mutations'
export { cloneWorkbook, restoreWorkbookInto } from './model/clone'
// ---- 公式重算(E4;可换引擎,HyperFormula 默认 + 可选 peer) ----
export { cellContentForEngine } from './formula/engine'
export type { FormulaEngine, FormulaEngineFactory, DirtyCell } from './formula/engine'
// 公式引擎工厂:`builtinFormulaEngineFactory` 是 1.14.0 起的默认(MIT,零依赖,~60 常用函数)。
// `hyperFormulaEngineFactory` = HyperFormula(GPL-3.0/商业;函数更全)。`:formula-engine` 可注入任一或自研。
// `defaultFormulaEngineFactory` 保留为 HyperFormula 别名(向后兼容显式注入它的旧代码)。
export { builtinFormulaEngineFactory, BuiltinFormulaEngine } from './formula/builtin'
export { FUNCTION_NAMES } from './formula/builtin/functions'
// 函数分类目录(公式选项卡 / 插入函数对话框用;只覆盖内置引擎支持的函数)
export { FUNCTION_CATEGORIES, functionMeta, parseSignature, type FunctionCategory, type FunctionMeta } from './formula/builtin/catalog'
export { KEYBOARD_SHORTCUTS, type ShortcutItem, type ShortcutGroup } from './viewer/shortcuts'
export { defaultFormulaEngineFactory, defaultFormulaEngineFactory as hyperFormulaEngineFactory } from './formula/hyperformula-adapter'
export { shiftFormulaRefs, rewriteWorkbookFormulas } from './formula/refs'
export type { ShiftSpec, ShiftAxis } from './formula/refs'
export { CellEditorHost } from './edit/editor-host'
export type { CellEditorContext, CellEditorFactory, EditorResolver, EditorCommitValue } from './edit/editor-context'

// ---- 插件 / 扩展点(框架无关) ----
export { definePlugin } from './plugin'
export type {
  ExcelPlugin,
  ExcelPluginContext,
  OverlayContext,
  OverlayNode,
  PluginEvent,
  Rect,
  ToolbarItem,
  ViewerApi,
  CreatePivotTableOptions,
  PivotOutput,
} from './plugin'

// ---- 布局 / 格式 ----
export { GridMetrics, colIndexToLetters } from './layout/grid-metrics'
export { formatValue } from './format/number-format'

// ---- 主题 ----
export { DEFAULT_THEME, mergeTheme } from './render/theme'
export type { ViewerTheme } from './render/theme'

// ---- 导出 / 打印 ----
export { WorkbookExporter } from './export/exporter'
export type { ExporterHost } from './export/exporter'
export { canvasToBlob, canvasToDataURL, downloadBlob } from './export/raster'
export type {
  ExportTarget,
  RenderExportOptions,
  ImageExportOptions,
  PdfExportOptions,
  PrintOptions,
  PageSetup,
  PageFormat,
  Orientation,
  Margins,
  PdfPageContext,
  BeforeRenderPage,
} from './export/types'
