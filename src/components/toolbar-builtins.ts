/**
 * 中性(无框架)的"样式类"内置工具构造器 —— 1.16.0 起把 core 已有的 setStyle 能力
 * (加粗/对齐/框线/合并/缩进/行列增删)接成工具栏项。三壳(Vue3/React/Vue2)的 builtinTool
 * 都委托给这里,避免 ~80 行逻辑三处复制漂移。
 *
 * 这些工具**不依赖壳的响应式状态**:active/disabled/label 全从 controller 的只读 getter 现算,
 * 各壳本来就在 render tick / 选区变化时重跑 builtinTool,故这里现算即可。
 */
import type { ResolvedToolbarItem } from './toolbar-types'
import { TOOLBAR_ICONS } from './toolbar-icons'
import type { ViewerController } from '@/core/viewer/controller'
import { colIndexToLetters } from '@/core/layout/grid-metrics'
import { FUNCTION_CATEGORIES, functionMeta } from '@/core/formula/builtin/catalog'
import { DEFAULT_PASTE_BEHAVIOR, PASTE_PRESET_VALUES_ONLY, type PasteBehavior } from '@/core/edit/paste-behavior'

/** 选择性粘贴预设(WPS 粘贴 ▾)。 */
const PASTE_ALL: Partial<PasteBehavior> = DEFAULT_PASTE_BEHAVIOR
const PASTE_VALUES_ONLY: Partial<PasteBehavior> = PASTE_PRESET_VALUES_ONLY
/** 值和格式:合并式——落值 + 样式/底色(源没写的保留目标),结构不动。 */
const PASTE_VALUES_FORMATS: Partial<PasteBehavior> = {
  cellStyle: 'merge', fill: 'merge', rowHeight: 'keep', colWidth: 'keep', sourceMerges: 'skip', targetMerges: 'keep', images: 'skip',
}

const I = (name: string) => TOOLBAR_ICONS[name]
const bi = (o: Partial<ResolvedToolbarItem> & { id: string }): ResolvedToolbarItem => ({ kind: 'builtin', ...o })

/** 常用字体名(下拉)。 */
const FONT_NAMES = ['宋体', '微软雅黑', '黑体', '楷体', 'Arial', 'Calibri', 'Times New Roman', 'Consolas']
/** 常用字号(下拉,pt)。 */
const FONT_SIZES = [9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 36]

export interface StyleToolCtx {
  controller: ViewerController | null
  editable: boolean
  hasSelection: boolean
}

/** 这些 id 由本模块负责;三壳的 builtinTool 判到就委托过来。 */
export const STYLE_TOOL_IDS = new Set([
  'paste', 'cut', 'clear-format',
  'bold', 'italic', 'underline', 'strike', 'font-name', 'font-size', 'font-grow', 'font-shrink', 'borders', 'fill-color', 'font-color',
  'align-left', 'align-center', 'align-right', 'valign', 'align-top', 'align-middle', 'align-bottom',
  'merge-cells', 'indent-inc', 'indent-dec', 'cells',
  'percent', 'comma', 'currency', 'decimal-inc', 'decimal-dec', 'autosum', 'comment',
  'fn-insert', 'fn-common', 'fn-logical', 'fn-text', 'fn-datetime', 'fn-lookup', 'fn-math', 'fn-more',
  'calc-options', 'recalc-workbook', 'recalc-sheet',
  'reapply', 'data-validation', 'dropdown-list', 'remove-duplicates', 'text-to-columns',
  'comment-new', 'comment-delete', 'comment-prev', 'comment-next', 'comment-show',
  'cell-lock', 'allow-edit-ranges', 'protect-sheet', 'protect-workbook', 'share-workbook',
  'view-formula-bar', 'view-headers', 'view-gridlines', 'view-taskpane',
  'fill', 'flash-fill', 'cell-styles', 'table-styles', 'convert', 'image',
  'print-preview',
  'page-setup', 'page-margins', 'page-orientation', 'paper-size', 'print-scale', 'print-titles',
  'print-gridlines', 'print-headings',
  'print-area', 'page-breaks', 'background',
  'freeze', 'clear',
])

/** 页边距预设(mm;对齐 Excel/WPS 普通/窄/宽)。 */
const MARGIN_PRESETS: Record<'normal' | 'narrow' | 'wide', { top: number; bottom: number; left: number; right: number; header: number; footer: number }> = {
  normal: { top: 19, bottom: 19, left: 18, right: 18, header: 8, footer: 8 },
  narrow: { top: 19, bottom: 19, left: 6, right: 6, header: 8, footer: 8 },
  wide: { top: 25, bottom: 25, left: 25, right: 25, header: 13, footer: 13 },
}

/** 单元格样式画廊(WPS/Excel「单元格样式」,按 5 组分类)。 */
const accentPatch = (bg: string) => ({ font: { bold: true, color: '#ffffff' }, fill: { type: 'solid', fgColor: bg } })
const CELL_STYLE_GROUPS: Array<[string, Array<[string, string, Record<string, unknown>]>]> = [
  ['好、差和适中', [
    ['常规', 'norm', { font: { bold: false, italic: false, underline: false, strike: false, color: '#1f2329' }, fill: { type: 'none' } }],
    ['好', 'good', { font: { color: '#0a7d3c' }, fill: { type: 'solid', fgColor: '#e2efe6' } }],
    ['差', 'bad', { font: { color: '#b42318' }, fill: { type: 'solid', fgColor: '#fde8e8' } }],
    ['适中', 'neutral', { font: { color: '#9a6a00' }, fill: { type: 'solid', fgColor: '#fff4ce' } }],
  ]],
  ['数据和模型', [
    ['计算', 'calc', { font: { bold: true, color: '#b45309' }, fill: { type: 'solid', fgColor: '#f2efe9' } }],
    ['检查单元格', 'check', { font: { bold: true, color: '#ffffff' }, fill: { type: 'solid', fgColor: '#8a8a8a' } }],
    ['解释性文本', 'explain', { font: { italic: true, color: '#6b7280' } }],
    ['警告文本', 'warntext', { font: { color: '#b42318' } }],
    ['链接单元格', 'link', { font: { color: '#0563c1', underline: true } }],
    ['输入', 'input', { font: { color: '#7f6000' }, fill: { type: 'solid', fgColor: '#ffe9b0' } }],
    ['注释', 'note', { fill: { type: 'solid', fgColor: '#fffbe6' } }],
    ['输出', 'output', { font: { bold: true, color: '#3f3f3f' }, fill: { type: 'solid', fgColor: '#efefef' } }],
  ]],
  ['标题', [
    ['标题', 'title', { font: { bold: true, size: 18, color: '#1f4e79' } }],
    ['标题 1', 'h1', { font: { bold: true, size: 15, color: '#1f4e79' }, borders: { bottom: { style: 'medium', color: '#4472c4' } } }],
    ['标题 2', 'h2', { font: { bold: true, size: 13, color: '#1f4e79' }, borders: { bottom: { style: 'thin', color: '#4472c4' } } }],
    ['标题 3', 'h3', { font: { bold: true, size: 12, color: '#2e75b6' } }],
    ['标题 4', 'h4', { font: { bold: true, color: '#2e75b6' } }],
    ['汇总', 'total', { font: { bold: true, color: '#1f2329' }, borders: { top: { style: 'thin', color: '#808080' }, bottom: { style: 'double', color: '#808080' } } }],
  ]],
  ['主题单元格样式', [
    ['强调 1', 'accent1', accentPatch('#4472c4')],
    ['强调 2', 'accent2', accentPatch('#ed7d31')],
    ['强调 3', 'accent3', accentPatch('#a5a5a5')],
    ['强调 4', 'accent4', accentPatch('#ffc000')],
    ['强调 5', 'accent5', accentPatch('#5b9bd5')],
    ['强调 6', 'accent6', accentPatch('#70ad47')],
  ]],
  ['数字格式', [
    ['货币', 'cur', { numFmt: '¥#,##0.00' }],
    ['货币[0]', 'cur0', { numFmt: '¥#,##0' }],
    ['百分比', 'pct', { numFmt: '0.00%' }],
    ['千位分隔', 'comma', { numFmt: '#,##0.00' }],
    ['千位分隔[0]', 'comma0', { numFmt: '#,##0' }],
  ]],
]

/** 表格样式画廊:深浅(浅色/中等深浅/深色)× 颜色。preset = `${key}-${tone}`。 */
const TABLE_STYLE_TONES: Array<[string, string]> = [['light', '浅色'], ['medium', '中等深浅'], ['dark', '深色']]
const TABLE_STYLE_COLORS: Array<[string, string, string]> = [
  ['blue', '蓝色', '#2b6cb0'], ['green', '绿色', '#217346'], ['orange', '橙色', '#c05621'],
  ['red', '红色', '#b42318'], ['purple', '紫色', '#7030a0'], ['teal', '青色', '#0e7c86'], ['gray', '灰色', '#6b7280'],
]

/** WPS 式调色板(标准色 + 灰阶;填充色 / 字体色下拉)。 */
const PALETTE: Array<[string, string]> = [
  ['#000000', '黑色'], ['#404040', '深灰'], ['#808080', '灰色'], ['#BFBFBF', '浅灰'], ['#FFFFFF', '白色'],
  ['#C00000', '深红'], ['#FF0000', '红色'], ['#FFC000', '橙色'], ['#FFFF00', '黄色'], ['#92D050', '浅绿'],
  ['#00B050', '绿色'], ['#00B0F0', '浅蓝'], ['#0070C0', '蓝色'], ['#002060', '深蓝'], ['#7030A0', '紫色'],
]
/** 规范化用户输入的颜色(补 #;非法回退空)。 */
function normHex(v: string): string {
  const s = v.trim()
  if (/^#?[0-9a-fA-F]{6}$/.test(s)) return s[0] === '#' ? s : '#' + s
  if (/^#?[0-9a-fA-F]{3}$/.test(s)) { const h = s.replace('#', ''); return '#' + h[0] + h[0] + h[1] + h[1] + h[2] + h[2] }
  return s // 交给下游(可能是颜色名)
}

/**
 * 构造一个样式类内置工具;不认识的 id 返 null(交回壳的 builtinTool 继续处理)。
 */
export function buildStyleTool(id: string, ctx: StyleToolCtx): ResolvedToolbarItem | null {
  if (!STYLE_TOOL_IDS.has(id)) return null
  const ctrl = ctx.controller
  const dis = !ctx.editable || !ctx.hasSelection
  const disE = !ctx.editable // 仅需 editable(粘贴等作用于活动格,不强制选区)
  const font = ctrl?.getSelectionFontState()
  const align = ctrl?.getSelectionAlignState()

  switch (id) {
    case 'paste':
      return bi({
        id, iconSvg: I('paste'), label: '粘贴', title: '粘贴(点=默认;▾ 选择性粘贴)', disabled: disE,
        onClick: () => void ctrl?.pasteFromClipboard(),
        items: [
          bi({ id: 'paste-all', label: '粘贴(全部)', title: '覆盖式 1:1(贴近源)', onClick: () => void ctrl?.pasteFromClipboard(PASTE_ALL) }),
          bi({ id: 'paste-values', label: '仅值', title: '只落值,样式/结构不动', onClick: () => void ctrl?.pasteFromClipboard(PASTE_VALUES_ONLY) }),
          bi({ id: 'paste-vf', label: '值和格式', title: '合并式:源没写的保留目标', onClick: () => void ctrl?.pasteFromClipboard(PASTE_VALUES_FORMATS) }),
          bi({ id: 'paste-sep', type: 'separator' }),
          bi({ id: 'paste-cfg', label: '粘贴行为…', title: '打开粘贴行为配置', onClick: () => ctrl?.openPasteConfigDialog() }),
        ],
      })
    case 'cut':
      return bi({ id, iconSvg: I('cut'), label: '剪切', title: '剪切 (Ctrl+X)', disabled: dis, onClick: () => void ctrl?.cutSelection() })
    case 'clear-format':
      return bi({ id, iconSvg: I('clear-format'), label: '清除格式', title: '清除选区格式(不删值)', disabled: dis, onClick: () => ctrl?.clearSelectionFormat() })
    case 'bold':
      return bi({ id, iconSvg: I('bold'), label: '加粗', title: '加粗 (选区)', active: !!font?.bold, disabled: dis, onClick: () => ctrl?.toggleSelectionFont('bold') })
    case 'italic':
      return bi({ id, iconSvg: I('italic'), label: '斜体', title: '斜体 (选区)', active: !!font?.italic, disabled: dis, onClick: () => ctrl?.toggleSelectionFont('italic') })
    case 'underline':
      return bi({
        id, iconSvg: I('underline'), label: '下划线', title: '下划线(点=单;▾ 双下划线)', active: !!font?.underline, disabled: dis,
        onClick: () => ctrl?.toggleSelectionFont('underline'),
        items: [
          bi({ id: 'ul-single', label: '单下划线', active: !!font?.underline && font?.underlineStyle !== 'double', onClick: () => ctrl?.setSelectionUnderline('single') }),
          bi({ id: 'ul-double', label: '双下划线', active: font?.underlineStyle === 'double', onClick: () => ctrl?.setSelectionUnderline('double') }),
          bi({ id: 'ul-sep', type: 'separator' }),
          bi({ id: 'ul-none', label: '无下划线', onClick: () => ctrl?.setSelectionUnderline('none') }),
        ],
      })
    case 'strike':
      return bi({ id, iconSvg: I('strike'), label: '删除线', title: '删除线 (选区)', disabled: dis, onClick: () => ctrl?.toggleSelectionFont('strike') })
    case 'font-grow':
      return bi({ id, iconSvg: I('font-grow'), label: '增大字号', title: '增大字号', disabled: dis, onClick: () => ctrl?.adjustSelectionFontSize(1) })
    case 'font-shrink':
      return bi({ id, iconSvg: I('font-shrink'), label: '减小字号', title: '减小字号', disabled: dis, onClick: () => ctrl?.adjustSelectionFontSize(-1) })
    case 'fill-color':
      return bi({
        id, iconSvg: I('fill-color'), label: '填充色', title: '填充色', disabled: dis,
        items: [
          bi({ id: 'fill-none', label: '无填充', onClick: () => ctrl?.setSelectionFill(null) }),
          ...PALETTE.map(([c, n]) => bi({ id: 'fill-' + c, label: n, swatch: c, onClick: () => ctrl?.setSelectionFill(c) })),
          bi({ id: 'fill-sep', type: 'separator' }),
          bi({ id: 'fill-custom', input: { placeholder: '其他颜色 #RRGGBB', onCommit: (v) => { const c = normHex(v); if (c) ctrl?.setSelectionFill(c) } } }),
        ],
      })
    case 'font-color':
      return bi({
        id, iconSvg: I('font-color'), label: '字体颜色', title: '字体颜色', disabled: dis,
        items: [
          ...PALETTE.map(([c, n]) => bi({ id: 'fc-' + c, label: n, swatch: c, onClick: () => ctrl?.setSelectionFontColor(c) })),
          bi({ id: 'fc-sep', type: 'separator' }),
          bi({ id: 'fc-custom', input: { placeholder: '其他颜色 #RRGGBB', onCommit: (v) => { const c = normHex(v); if (c) ctrl?.setSelectionFontColor(c) } } }),
        ],
      })
    case 'align-top':
      return bi({ id, iconSvg: I('align-top'), label: '顶端对齐', title: '顶端对齐', active: align?.vAlign === 'top', disabled: dis, onClick: () => ctrl?.setSelectionVAlign('top') })
    case 'align-middle':
      return bi({ id, iconSvg: I('align-vmiddle'), label: '垂直居中', title: '垂直居中', active: align?.vAlign === 'middle', disabled: dis, onClick: () => ctrl?.setSelectionVAlign('middle') })
    case 'align-bottom':
      return bi({ id, iconSvg: I('align-bottom'), label: '底端对齐', title: '底端对齐', active: align?.vAlign === 'bottom', disabled: dis, onClick: () => ctrl?.setSelectionVAlign('bottom') })
    case 'percent':
      return bi({ id, iconSvg: I('percent'), label: '百分比', title: '百分比样式 (0%)', disabled: dis, onClick: () => ctrl?.setSelectionNumberFormat('0%') })
    case 'comma':
      return bi({ id, iconSvg: I('comma'), label: '千分位', title: '千分位样式 (#,##0.00)', disabled: dis, onClick: () => ctrl?.setSelectionNumberFormat('#,##0.00') })
    case 'currency':
      return bi({ id, iconSvg: I('currency'), label: '货币', title: '货币样式 (¥#,##0.00)', disabled: dis, onClick: () => ctrl?.setSelectionNumberFormat('¥#,##0.00') })
    case 'decimal-inc':
      return bi({ id, iconSvg: I('decimal-inc'), label: '增加小数位', title: '增加小数位', disabled: dis, onClick: () => ctrl?.adjustSelectionDecimals(1) })
    case 'decimal-dec':
      return bi({ id, iconSvg: I('decimal-dec'), label: '减少小数位', title: '减少小数位', disabled: dis, onClick: () => ctrl?.adjustSelectionDecimals(-1) })
    case 'autosum':
      return bi({
        id, iconSvg: I('autosum'), label: '求和', title: '自动求和(点=SUM;▾ 选其它)', disabled: dis,
        onClick: () => ctrl?.autoSumSelection('sum'),
        items: [
          bi({ id: 'sum-sum', label: '求和', onClick: () => ctrl?.autoSumSelection('sum') }),
          bi({ id: 'sum-avg', label: '平均值', onClick: () => ctrl?.autoSumSelection('average') }),
          bi({ id: 'sum-count', label: '计数', onClick: () => ctrl?.autoSumSelection('count') }),
          bi({ id: 'sum-max', label: '最大值', onClick: () => ctrl?.autoSumSelection('max') }),
          bi({ id: 'sum-min', label: '最小值', onClick: () => ctrl?.autoSumSelection('min') }),
        ],
      })
    // ---- 公式选项卡:函数库(点函数 → 插入函数对话框)----
    case 'fn-insert':
      return bi({ id, iconSvg: I('fx'), label: '插入函数', title: '插入函数(选函数 + 逐参填写 + 结果预览)', disabled: disE, onClick: () => ctrl?.openInsertFunctionDialog() })
    case 'fn-common': case 'fn-logical': case 'fn-text': case 'fn-datetime': case 'fn-lookup': case 'fn-math': {
      const key = id.slice(3) // fn-xxx → xxx
      const cat = FUNCTION_CATEGORIES.find((c) => c.key === key)
      return bi({
        id, iconSvg: I('function'), label: cat?.name ?? id, title: `${cat?.name ?? ''} 函数`, disabled: disE,
        items: (cat?.fns ?? []).map((n) => bi({ id: `${key}-${n}`, label: n, title: functionMeta(n).signature, onClick: () => ctrl?.openInsertFunctionDialog(n) })),
      })
    }
    case 'fn-more': {
      const stat = FUNCTION_CATEGORIES.find((c) => c.key === 'stat')
      const info = FUNCTION_CATEGORIES.find((c) => c.key === 'info')
      return bi({
        id, iconSvg: I('function'), label: '其他函数', title: '统计 / 信息 函数', disabled: disE,
        items: [
          bi({ id: 'more-hdr-stat', label: '统计', disabled: true }),
          ...(stat?.fns ?? []).map((n) => bi({ id: `stat-${n}`, label: n, title: functionMeta(n).signature, onClick: () => ctrl?.openInsertFunctionDialog(n) })),
          bi({ id: 'more-sep', type: 'separator' }),
          bi({ id: 'more-hdr-info', label: '信息', disabled: true }),
          ...(info?.fns ?? []).map((n) => bi({ id: `info-${n}`, label: n, title: functionMeta(n).signature, onClick: () => ctrl?.openInsertFunctionDialog(n) })),
        ],
      })
    }
    // ---- 公式选项卡:计算 ----
    case 'calc-options': {
      const mode = ctrl?.getCalcMode() ?? 'auto'
      return bi({
        id, iconSvg: I('calc-options'), label: '计算选项', title: '自动 / 手动 计算', disabled: disE, showLabel: true,
        items: [
          bi({ id: 'calc-auto', label: '自动', active: mode === 'auto', onClick: () => ctrl?.setCalcMode('auto') }),
          bi({ id: 'calc-manual', label: '手动(编辑后需手动重算)', active: mode === 'manual', onClick: () => ctrl?.setCalcMode('manual') }),
        ],
      })
    }
    case 'recalc-workbook':
      return bi({ id, iconSvg: I('recalc'), label: '重算工作簿', title: '重算所有公式(需开启公式重算)', disabled: disE, showLabel: true, onClick: () => ctrl?.recalcAll() })
    case 'recalc-sheet':
      return bi({ id, iconSvg: I('recalc'), label: '计算工作表', title: '只重算当前工作表', disabled: disE, showLabel: true, onClick: () => ctrl?.recalcActiveSheet() })
    // ---- 数据选项卡 ----
    case 'reapply':
      return bi({ id, iconSvg: I('reapply'), label: '重新应用', title: '重新应用当前筛选', showLabel: true, disabled: !ctrl?.hasFilters?.(), onClick: () => ctrl?.reapplyFilters() })
    case 'data-validation':
      return bi({ id, iconSvg: I('data-validation'), label: '有效性', title: '数据有效性(建/改验证规则)', disabled: disE, onClick: () => ctrl?.openDataValidationDialog() })
    case 'dropdown-list':
      return bi({ id, iconSvg: I('dropdown-list'), label: '下拉列表', title: '设置下拉列表(列表型数据有效性)', disabled: disE, onClick: () => ctrl?.openDataValidationDialog('list') })
    case 'remove-duplicates':
      return bi({ id, iconSvg: I('remove-duplicates'), label: '重复项', title: '删除重复项', disabled: dis, onClick: () => ctrl?.openRemoveDuplicatesDialog() })
    case 'text-to-columns':
      return bi({ id, iconSvg: I('text-to-columns'), label: '分列', title: '文本分列(按分隔符拆当前列)', disabled: dis, onClick: () => ctrl?.openTextToColumnsDialog() })
    case 'freeze': {
      const fz = ctrl?.getFreezeState?.()
      const frozen = !!(fz && (fz.frozenRows || fz.frozenCols))
      // 动态标签随活动格(WPS:活动格 F3 → 冻结至第2行E列 = 冻前 fr=2 行 / fc=5 列)
      const a = ctrl?.getActiveCell?.()
      const fr = a?.row ?? 0
      const fc = a?.col ?? 0
      const rowPart = `第${fr}行`
      const colPart = `第${colIndexToLetters(Math.max(0, fc - 1))}列`
      const activeLabel = fr > 0 && fc > 0 ? `冻结至第${fr}行${colIndexToLetters(fc - 1)}列` : fr > 0 ? `冻结至${rowPart}` : fc > 0 ? `冻结至${colPart}` : '冻结至活动格'
      // 悬停某项 → 高亮将冻结的区域(灰底 + 分割线加重,对齐 WPS);移出 → 清预览
      const hov = (mode: 'active' | 'activeRow' | 'activeCol' | 'header' | 'firstRow' | 'firstCol') => ({
        onHover: () => ctrl?.previewFreezeMode(mode),
        onHoverEnd: () => ctrl?.clearFreezePreview(),
      })
      return bi({
        id, iconSvg: I('freeze'), label: '冻结', title: '冻结窗格(WPS 冻结 ▾)', active: frozen,
        items: [
          bi({ id: 'fz-panes', label: activeLabel, title: '冻结活动格上方所有行 + 左侧所有列', disabled: fr === 0 && fc === 0, onClick: () => ctrl?.freezePanes('active'), ...hov('active') }),
          bi({ id: 'fz-active-row', label: `冻结至${rowPart}`, title: '只冻结活动格上方的行', disabled: fr === 0, onClick: () => ctrl?.freezePanes('activeRow'), ...hov('activeRow') }),
          bi({ id: 'fz-active-col', label: `冻结至${colPart}`, title: '只冻结活动格左侧的列', disabled: fc === 0, onClick: () => ctrl?.freezePanes('activeCol'), ...hov('activeCol') }),
          bi({ id: 'fz-header', label: '冻结表头', title: '智能识别表头行并冻结(含上方标题行)', onClick: () => ctrl?.freezePanes('header'), ...hov('header') }),
          bi({ id: 'fz-row', label: '冻结首行', onClick: () => ctrl?.freezePanes('firstRow'), ...hov('firstRow') }),
          bi({ id: 'fz-col', label: '冻结首列', onClick: () => ctrl?.freezePanes('firstCol'), ...hov('firstCol') }),
          ...(frozen ? [bi({ id: 'fz-sep', type: 'separator' as const }), bi({ id: 'fz-none', label: '取消冻结', onClick: () => ctrl?.freezePanes('none') })] : []),
        ],
      })
    }
    case 'clear':
      return bi({
        id, iconSvg: I('clear-format'), label: '清除', title: '清除(全部/格式/内容/批注)', disabled: dis,
        items: [
          bi({ id: 'clr-all', label: '全部清除', onClick: () => ctrl?.clearSelectionCells('all') }),
          bi({ id: 'clr-fmt', label: '清除格式', onClick: () => ctrl?.clearSelectionCells('formats') }),
          bi({ id: 'clr-content', label: '清除内容', onClick: () => ctrl?.clearSelectionCells('content') }),
          bi({ id: 'clr-comment', label: '清除批注', onClick: () => ctrl?.clearSelectionCells('comments') }),
        ],
      })
    case 'print-preview':
      // 打印预览:只读也可用(不 gate editable),生成分页页图弹全屏预览
      return bi({ id, iconSvg: I('print-preview'), label: '打印预览', title: '打印预览(分页 + 打印)', onClick: () => void ctrl?.openPrintPreview() })
    case 'page-setup':
      return bi({ id, iconSvg: I('page-setup'), label: '页面设置', title: '方向/纸张/缩放/页边距/打印区域/打印标题', disabled: disE, onClick: () => ctrl?.openPageSetupDialog() })
    case 'page-margins': {
      const m = ctrl?.getPageSetup()?.margins
      const eq = (p: keyof typeof MARGIN_PRESETS) => { const a = MARGIN_PRESETS[p]; return !!m && m.top === a.top && m.bottom === a.bottom && m.left === a.left && m.right === a.right }
      const set = (p: keyof typeof MARGIN_PRESETS) => ctrl?.setPageSetup({ ...(ctrl?.getPageSetup() ?? {}), margins: { ...MARGIN_PRESETS[p] } })
      return bi({
        id, iconSvg: I('page-margins'), label: '页边距', title: '页边距(预设 / 自定义)', disabled: disE,
        items: [
          bi({ id: 'mg-normal', label: '普通', title: '上下19 左右18 页眉页脚8 (mm)', active: eq('normal'), onClick: () => set('normal') }),
          bi({ id: 'mg-narrow', label: '窄', title: '左右6 (mm)', active: eq('narrow'), onClick: () => set('narrow') }),
          bi({ id: 'mg-wide', label: '宽', title: '四周25 (mm)', active: eq('wide'), onClick: () => set('wide') }),
          bi({ id: 'mg-sep', type: 'separator' }),
          bi({ id: 'mg-custom', label: '自定义页边距…', onClick: () => ctrl?.openPageSetupDialog() }),
        ],
      })
    }
    case 'page-orientation': {
      const ori = ctrl?.getPageSetup()?.orientation ?? 'portrait'
      const set = (o: 'portrait' | 'landscape') => ctrl?.setPageSetup({ ...(ctrl?.getPageSetup() ?? {}), orientation: o })
      return bi({
        id, iconSvg: I('page-orientation'), label: '纸张方向', title: '纸张方向', disabled: disE,
        items: [
          bi({ id: 'ori-portrait', label: '纵向', active: ori !== 'landscape', onClick: () => set('portrait') }),
          bi({ id: 'ori-landscape', label: '横向', active: ori === 'landscape', onClick: () => set('landscape') }),
        ],
      })
    }
    case 'paper-size': {
      const pf = ctrl?.getPageSetup()?.paperFormat
      const cur = Array.isArray(pf) ? '' : (pf ?? 'a4')
      const set = (p: 'a4' | 'a3' | 'letter') => ctrl?.setPageSetup({ ...(ctrl?.getPageSetup() ?? {}), paperFormat: p })
      return bi({
        id, iconSvg: I('paper-size'), label: '纸张大小', title: '纸张大小', disabled: disE,
        items: [
          bi({ id: 'ps-a4', label: 'A4', active: cur === 'a4', onClick: () => set('a4') }),
          bi({ id: 'ps-a3', label: 'A3', active: cur === 'a3', onClick: () => set('a3') }),
          bi({ id: 'ps-letter', label: 'Letter', active: cur === 'letter', onClick: () => set('letter') }),
        ],
      })
    }
    case 'print-scale': {
      const ps = ctrl?.getPageSetup() ?? {}
      const patch = (p: Record<string, unknown>) => ctrl?.setPageSetup({ ...(ctrl?.getPageSetup() ?? {}), ...p })
      return bi({
        id, iconSvg: I('print-scale'), label: '打印缩放', title: '打印缩放', disabled: disE,
        items: [
          bi({ id: 'sc-100', label: '无缩放(100%)', active: !ps.fitToPage && (ps.scale ?? 100) === 100, onClick: () => patch({ fitToPage: false, scale: 100 }) }),
          bi({ id: 'sc-fit', label: '将整个工作表打印在一页', active: !!ps.fitToPage, onClick: () => patch({ fitToPage: true }) }),
          bi({ id: 'sc-sep', type: 'separator' }),
          bi({ id: 'sc-custom', label: '自定义缩放…', onClick: () => ctrl?.openPageSetupDialog() }),
        ],
      })
    }
    case 'print-titles':
      return bi({ id, iconSvg: I('print-titles'), label: '打印标题', title: '设置顶端标题行 / 左侧标题列(每页重复)', disabled: disE, onClick: () => ctrl?.openPageSetupDialog() })
    case 'print-gridlines': {
      const on = !!ctrl?.getPageSetup()?.printGridLines
      return bi({ id, iconSvg: I('print-gridlines'), label: '打印网格线', title: '打印/导出时输出网格线', active: on, showLabel: true, disabled: disE, onClick: () => ctrl?.setPageSetup({ ...(ctrl?.getPageSetup() ?? {}), printGridLines: !on }) })
    }
    case 'print-headings': {
      const on = !!ctrl?.getPageSetup()?.printHeadings
      return bi({ id, iconSvg: I('print-headings'), label: '打印行号列标', title: '打印时输出行号与列标(.xlsx 往返;我方 PDF/打印底图暂不画头)', active: on, showLabel: true, disabled: disE, onClick: () => ctrl?.setPageSetup({ ...(ctrl?.getPageSetup() ?? {}), printHeadings: !on }) })
    }
    case 'print-area':
      return bi({
        id, iconSvg: I('print-area'), label: '打印区域', title: '设置打印区域', disabled: disE,
        items: [
          bi({ id: 'pa-set', label: '设为打印区域(选区)', disabled: !ctx.hasSelection, onClick: () => ctrl?.setPrintAreaFromSelection() }),
          bi({ id: 'pa-clr', label: '取消打印区域', onClick: () => ctrl?.setPageSetup({ ...(ctrl?.getPageSetup() ?? {}), printArea: undefined }) }),
        ],
      })
    case 'page-breaks':
      return bi({
        id, iconSvg: I('page-breaks'), label: '分页符', title: '插入/删除分页符(在活动单元格)', disabled: disE,
        items: [
          bi({ id: 'pb-row', label: '插入/删除 行分页符', onClick: () => ctrl?.togglePageBreakAt('row') }),
          bi({ id: 'pb-col', label: '插入/删除 列分页符', onClick: () => ctrl?.togglePageBreakAt('col') }),
          bi({ id: 'pb-sep', type: 'separator' }),
          bi({ id: 'pb-clr', label: '全部清除', onClick: () => ctrl?.clearPageBreaks() }),
        ],
      })
    case 'background':
      return bi({ id, iconSvg: I('background'), label: '背景图片', title: '工作表背景图片 / 文字水印', disabled: disE, onClick: () => ctrl?.openBackgroundDialog() })
    case 'comment':
      return bi({ id, iconSvg: I('comment'), label: '批注', title: '插入/编辑批注(活动格)', disabled: disE, onClick: () => ctrl?.openCommentEditor() })
    // ---- 审阅选项卡:批注 ----
    case 'comment-new':
      return bi({ id, iconSvg: I('comment-new'), label: '新建批注', title: '在活动格新建/编辑批注', disabled: disE, onClick: () => ctrl?.openCommentEditor() })
    case 'comment-delete':
      return bi({ id, iconSvg: I('comment-delete'), label: '删除批注', title: '删除活动格批注', disabled: disE || !ctrl?.activeHasComment?.(), onClick: () => ctrl?.deleteActiveComment() })
    case 'comment-prev':
      return bi({ id, iconSvg: I('comment-prev'), label: '上一条', title: '上一条批注', disabled: !ctrl?.hasAnyComment?.(), onClick: () => ctrl?.gotoComment(-1) })
    case 'comment-next':
      return bi({ id, iconSvg: I('comment-next'), label: '下一条', title: '下一条批注', disabled: !ctrl?.hasAnyComment?.(), onClick: () => ctrl?.gotoComment(1) })
    case 'comment-show':
      return bi({ id, iconSvg: I('comment-show'), label: '显示', title: '显示/隐藏所有批注', active: !!ctrl?.isShowAllComments?.(), onClick: () => ctrl?.toggleShowAllComments() })
    // ---- 审阅选项卡:保护 ----
    case 'cell-lock':
      return bi({ id, iconSvg: I('cell-lock'), label: '锁定单元格', title: '锁定/解锁选区(仅在保护工作表时生效)', disabled: disE, active: !!ctrl?.isSelectionLocked?.(), onClick: () => ctrl?.toggleCellLock() })
    case 'allow-edit-ranges':
      return bi({ id, iconSvg: I('allow-edit-ranges'), label: '允许编辑区域', title: '设置保护时仍可编辑的区域', disabled: disE, onClick: () => ctrl?.openAllowEditRangesDialog() })
    case 'protect-sheet':
      return bi({ id, iconSvg: I('protect-sheet'), label: '保护工作表', title: '保护 / 撤销保护当前工作表', disabled: disE, active: !!ctrl?.isSheetProtected?.(), onClick: () => ctrl?.openProtectSheetDialog() })
    case 'protect-workbook':
      return bi({ id, iconSvg: I('protect-workbook'), label: '保护工作簿', title: '保护 / 撤销保护工作簿结构', disabled: disE, active: !!ctrl?.isWorkbookProtected?.(), onClick: () => ctrl?.openProtectWorkbookDialog() })
    case 'share-workbook':
      return bi({ id, iconSvg: I('share-workbook'), label: '共享工作簿', title: '该特性已被官方弃用', onClick: () => ctrl?.shareWorkbookNotice() })
    // ---- 视图选项卡:显示开关(WPS 复选样式;active 反映开/关)----
    case 'view-formula-bar':
      return bi({ id, iconSvg: I('view-formula-bar'), label: '编辑栏', title: '显示/隐藏编辑栏', showLabel: true, active: ctrl?.isFormulaBarVisible?.() ?? true, onClick: () => ctrl?.toggleFormulaBar() })
    case 'view-headers':
      return bi({ id, iconSvg: I('view-headers'), label: '行号列标', title: '显示/隐藏行号列标', showLabel: true, active: ctrl?.areHeadersVisible?.() ?? true, onClick: () => ctrl?.toggleHeaders() })
    case 'view-gridlines':
      return bi({ id, iconSvg: I('view-gridlines'), label: '网格线', title: '显示/隐藏网格线', showLabel: true, active: ctrl?.isGridLinesVisible?.() ?? true, onClick: () => ctrl?.toggleGridLines() })
    case 'view-taskpane':
      return bi({ id, iconSvg: I('view-taskpane'), label: '任务窗格', title: '显示/隐藏任务窗格', showLabel: true, active: !!ctrl?.isTaskPaneOpen?.(), onClick: () => ctrl?.toggleTaskPane() })
    case 'fill':
      return bi({
        id, iconSvg: I('fill'), label: '填充', title: '填充(值+格式;公式自动改相对引用)', disabled: dis,
        items: [
          bi({ id: 'fill-down', label: '向下填充', title: '向下填充 (Ctrl+D)', onClick: () => ctrl?.fillSelection('down') }),
          bi({ id: 'fill-right', label: '向右填充', title: '向右填充 (Ctrl+R)', onClick: () => ctrl?.fillSelection('right') }),
          bi({ id: 'fill-up', label: '向上填充', onClick: () => ctrl?.fillSelection('up') }),
          bi({ id: 'fill-left', label: '向左填充', onClick: () => ctrl?.fillSelection('left') }),
          bi({ id: 'fill-sep1', type: 'separator' }),
          bi({ id: 'fill-series', label: '序列…', title: '等差/等比/日期序列', onClick: () => ctrl?.openFillSeriesDialog() }),
          bi({ id: 'fill-sep2', type: 'separator' }),
          bi({ id: 'fill-fmt', label: '仅填充格式(向下)', onClick: () => ctrl?.fillSelection('down', 'formats') }),
          bi({ id: 'fill-noval', label: '不带格式填充(向下)', onClick: () => ctrl?.fillSelection('down', 'values') }),
        ],
      })
    case 'flash-fill':
      return bi({ id, iconSvg: I('flash-fill'), label: '快速填充', title: '快速填充(Ctrl+E:按样例推断左侧源列变换)', disabled: dis, onClick: () => ctrl?.flashFill() })
    case 'image': {
      const imode = ctrl?.getImageInsertMode() ?? 'float'
      return bi({
        id, iconSvg: I('image'), label: '图片', title: '插入图片(浮动式 / 嵌入到单元格)', disabled: disE,
        onClick: () => void ctrl?.openImagePicker(imode), // 点主按钮 = 本地图片(当前模式)
        items: [
          bi({ id: 'img-mode-float', label: '浮动式图片', active: imode === 'float', keepOpen: true, onClick: () => ctrl?.setImageInsertMode('float') }),
          bi({ id: 'img-mode-cell', label: '嵌入到单元格', active: imode === 'cell', keepOpen: true, onClick: () => ctrl?.setImageInsertMode('cell') }),
          bi({ id: 'img-msep', type: 'separator' }),
          bi({ id: 'img-local', label: '本地图片(P)', onClick: () => void ctrl?.openImagePicker(imode) }),
          bi({ id: 'img-batch', label: '批量插图(B)', onClick: () => void ctrl?.openImagePicker(imode, { multiple: true }) }),
          bi({ id: 'img-psep', type: 'separator' }),
          bi({ id: 'img-phone', label: '手机图片/拍照', disabled: true }),
        ],
      })
    }
    case 'cell-styles':
      return bi({
        id, iconSvg: I('cell-styles'), label: '单元格样式', title: '套用单元格样式画廊', disabled: dis,
        items: CELL_STYLE_GROUPS.flatMap(([g, presets], gi) => [
          ...(gi > 0 ? [bi({ id: 'csg-sep-' + gi, type: 'separator' as const })] : []),
          bi({ id: 'csg-hdr-' + gi, label: g, disabled: true }),
          ...presets.map(([label, key, patch]) => bi({ id: 'cs-' + key, label, onClick: () => ctrl?.applySelectionStyle(patch as never) })),
        ]),
      })
    case 'table-styles':
      return bi({
        id, iconSvg: I('table-styles'), label: '表格样式', title: '套用表格样式画廊(表头+隔行+边框)', disabled: dis,
        items: TABLE_STYLE_TONES.flatMap(([tone, toneLabel], ti) => [
          ...(ti > 0 ? [bi({ id: 'tsg-sep-' + ti, type: 'separator' as const })] : []),
          bi({ id: 'tsg-hdr-' + tone, label: toneLabel, disabled: true }),
          ...TABLE_STYLE_COLORS.map(([key, label, sw]) => bi({ id: `ts-${key}-${tone}`, label, swatch: sw, onClick: () => ctrl?.applyTableStyle(`${key}-${tone}`) })),
        ]),
      })
    case 'convert':
      return bi({
        id, iconSvg: I('convert'), label: '转换', title: '文本 ↔ 数值 转换', disabled: dis,
        items: [
          bi({ id: 'cv-t2n', label: '文本 → 数值', onClick: () => ctrl?.convertSelection('text-to-number') }),
          bi({ id: 'cv-n2t', label: '数值 → 文本', onClick: () => ctrl?.convertSelection('number-to-text') }),
        ],
      })
    case 'font-name':
      return bi({
        id, iconSvg: I('font'), label: font?.name || '字体', title: '字体', disabled: dis,
        items: [
          bi({ id: 'font-input', input: { placeholder: '字体名', value: font?.name, onCommit: (v) => { if (v.trim()) ctrl?.setSelectionFontName(v.trim()) } } }),
          bi({ id: 'font-isep', type: 'separator' }),
          ...FONT_NAMES.map((n) => bi({ id: 'font-' + n, label: n, active: font?.name === n, onClick: () => ctrl?.setSelectionFontName(n) })),
        ],
      })
    case 'font-size':
      return bi({
        id, iconSvg: I('font-size'), label: font?.size != null ? String(font.size) : '字号', title: '字号', disabled: dis,
        items: [
          bi({ id: 'fs-input', input: { placeholder: '字号', value: font?.size != null ? String(font.size) : '', onCommit: (v) => { const n = parseFloat(v); if (n > 0) ctrl?.setSelectionFontSize(n) } } }),
          bi({ id: 'fs-isep', type: 'separator' }),
          ...FONT_SIZES.map((s) => bi({ id: 'fs-' + s, label: String(s), active: font?.size === s, onClick: () => ctrl?.setSelectionFontSize(s) })),
        ],
      })
    case 'borders':
      return bi({
        id, iconSvg: I('borders'), label: '框线', title: '框线', disabled: dis,
        items: [
          bi({ id: 'border-all', label: '所有框线', onClick: () => ctrl?.setSelectionBorders('all') }),
          bi({ id: 'border-outer', label: '外侧框线', onClick: () => ctrl?.setSelectionBorders('outer') }),
          bi({ id: 'border-sep1', type: 'separator' }),
          bi({ id: 'border-top', label: '上框线', onClick: () => ctrl?.setSelectionBorders('top') }),
          bi({ id: 'border-bottom', label: '下框线', onClick: () => ctrl?.setSelectionBorders('bottom') }),
          bi({ id: 'border-left', label: '左框线', onClick: () => ctrl?.setSelectionBorders('left') }),
          bi({ id: 'border-right', label: '右框线', onClick: () => ctrl?.setSelectionBorders('right') }),
          bi({ id: 'border-sep2', type: 'separator' }),
          bi({ id: 'border-none', label: '无框线', onClick: () => ctrl?.setSelectionBorders('none') }),
        ],
      })
    case 'align-left':
      return bi({ id, iconSvg: I('align-left'), label: '左对齐', title: '左对齐', active: align?.hAlign === 'left', disabled: dis, onClick: () => ctrl?.setSelectionHAlign('left') })
    case 'align-center':
      return bi({ id, iconSvg: I('align-center'), label: '居中', title: '水平居中', active: align?.hAlign === 'center', disabled: dis, onClick: () => ctrl?.setSelectionHAlign('center') })
    case 'align-right':
      return bi({ id, iconSvg: I('align-right'), label: '右对齐', title: '右对齐', active: align?.hAlign === 'right', disabled: dis, onClick: () => ctrl?.setSelectionHAlign('right') })
    case 'valign':
      return bi({
        id, iconSvg: I('align-middle'), label: '垂直对齐', title: '垂直对齐', disabled: dis,
        items: [
          bi({ id: 'valign-top', label: '顶端对齐', active: align?.vAlign === 'top', onClick: () => ctrl?.setSelectionVAlign('top') }),
          bi({ id: 'valign-middle', label: '垂直居中', active: align?.vAlign === 'middle', onClick: () => ctrl?.setSelectionVAlign('middle') }),
          bi({ id: 'valign-bottom', label: '底端对齐', active: align?.vAlign === 'bottom', onClick: () => ctrl?.setSelectionVAlign('bottom') }),
        ],
      })
    case 'merge-cells':
      return bi({
        id, iconSvg: I('merge'), label: '合并', title: '合并居中 / 合并 / 取消合并', disabled: dis,
        items: [
          bi({ id: 'merge-center', label: '合并居中', onClick: () => ctrl?.mergeCenterSelection() }),
          bi({ id: 'merge-do', label: '合并单元格', onClick: () => { const s = ctrl?.getSelection(); if (s) ctrl?.mergeCells(s) } }),
          bi({ id: 'merge-undo', label: '取消合并', onClick: () => { const s = ctrl?.getSelection(); if (s) ctrl?.unmergeCells(s) } }),
        ],
      })
    case 'indent-inc':
      return bi({ id, iconSvg: I('indent-inc'), label: '增加缩进', title: '增加缩进', disabled: dis, onClick: () => ctrl?.adjustSelectionIndent(1) })
    case 'indent-dec':
      return bi({ id, iconSvg: I('indent-dec'), label: '减少缩进', title: '减少缩进', disabled: dis, onClick: () => ctrl?.adjustSelectionIndent(-1) })
    case 'cells': {
      const a = ctrl?.getActiveCell()
      const noCell = !ctx.editable || !a
      return bi({
        id, iconSvg: I('cells'), label: '行和列', title: '插入/删除/隐藏/最适合 行列', disabled: noCell,
        items: [
          bi({ id: 'ins-row', label: '在上方插入行', disabled: !a, onClick: () => a && ctrl?.insertRows(a.row, 1) }),
          bi({ id: 'ins-col', label: '在左侧插入列', disabled: !a, onClick: () => a && ctrl?.insertCols(a.col, 1) }),
          bi({ id: 'cells-sep1', type: 'separator' }),
          bi({ id: 'del-row', label: '删除整行', disabled: !a, onClick: () => a && ctrl?.deleteRows(a.row, 1) }),
          bi({ id: 'del-col', label: '删除整列', disabled: !a, onClick: () => a && ctrl?.deleteCols(a.col, 1) }),
          bi({ id: 'cells-sep2', type: 'separator' }),
          bi({ id: 'fit-row', label: '最适合的行高', onClick: () => ctrl?.autoFitSelection('row') }),
          bi({ id: 'fit-col', label: '最适合的列宽', onClick: () => ctrl?.autoFitSelection('col') }),
          bi({ id: 'cells-sep3', type: 'separator' }),
          bi({ id: 'hide-row', label: '隐藏行', onClick: () => ctrl?.setSelectionRowsHidden(true) }),
          bi({ id: 'hide-col', label: '隐藏列', onClick: () => ctrl?.setSelectionColsHidden(true) }),
          bi({ id: 'show-row', label: '显示行', onClick: () => ctrl?.setSelectionRowsHidden(false) }),
          bi({ id: 'show-col', label: '显示列', onClick: () => ctrl?.setSelectionColsHidden(false) }),
        ],
      })
    }
  }
  return null
}
