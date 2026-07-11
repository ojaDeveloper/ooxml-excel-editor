/**
 * Ribbon(工具板块)中性类型 + 注册表 + 解析器。
 *
 * 无框架依赖(不 import vue/react),三壳(Vue3/React/Vue2)+ 设置面板共用。
 *
 * 概念:
 *  - `ToolSection`(工具板块) = 一个选项卡,有 id/名字/工具 id 列表,可由用户自定义。
 *  - 工具本身是"实体":`TOOL_CATALOG` 给每个工具 id 一份静态元数据(标签/图标/分组/门控),
 *    三壳各自的 `builtinTool(id)` 提供该 id 的**行为**(闭包壳的响应式状态)。板块只引用 id。
 *  - `resolveRibbon()` 是纯函数:把 `ribbon` / `:toolbar` prop + 持久化用户态 解析成最终板块结构。
 *    向后兼容:老的 `:toolbar` prop 被映射成单个不可编辑板块(无 tab 条,视觉等同旧工具栏)。
 */
import type { ToolbarItem } from '@/core/plugin'
import type { ResolvedToolbarItem } from './toolbar-types'

/** 解析后的一个 Ribbon 命名组(供 RibbonBar 分组渲染)。 */
export interface ResolvedRibbonGroup {
  id: string
  name: string
  items: ResolvedToolbarItem[]
}

/** WPS 面板里组内的一"段":一个大按钮,或一串小按钮(已按 rowbreak 分好行)。 */
export type RibbonSeg =
  | { kind: 'large'; item: ResolvedToolbarItem }
  | { kind: 'smalls'; rows: ResolvedToolbarItem[][] }

/** 把一串小按钮按 rowbreak(type==='rowbreak')切成多行(无则单行)。 */
function toRows(items: ResolvedToolbarItem[]): ResolvedToolbarItem[][] {
  const rows: ResolvedToolbarItem[][] = [[]]
  for (const it of items) {
    if (it.type === 'rowbreak') rows.push([])
    else rows[rows.length - 1].push(it)
  }
  return rows.filter((r) => r.length)
}

/** 把一个组的 items 切成段:连续 small 合成一段(内部按 rowbreak 分行),每个 large 单独一段。三壳共用。 */
export function segmentGroupItems(items: ResolvedToolbarItem[]): RibbonSeg[] {
  const segs: RibbonSeg[] = []
  let buf: ResolvedToolbarItem[] = []
  const flush = () => { if (buf.length) { segs.push({ kind: 'smalls', rows: toRows(buf) }); buf = [] } }
  for (const it of items) {
    if (it.type === 'separator') { flush(); segs.push({ kind: 'smalls', rows: [[it]] }); continue }
    if (it.size === 'large') { flush(); segs.push({ kind: 'large', item: it }) }
    else buf.push(it)
  }
  flush()
  return segs
}

/** 工具大小(WPS 面板排版):large = 图标在上文字在下的大按钮;small = 小图标按钮(排两行)。 */
export type ToolSize = 'large' | 'small'

/** WPS 式命名子组(选项卡内的一块:剪贴板 / 字体 / 对齐 …),组名显示在底部。 */
export interface ToolGroup {
  id: string
  /** 组名(面板底部居中显示;空串则不显示组名)。 */
  name: string
  /** 有序工具 id,引用 TOOL_CATALOG;字面量 'separator' | '|' 作组内竖分隔。 */
  tools: string[]
}

/** 一个用户可定义的 Ribbon 选项卡(工具板块)。 */
export interface ToolSection {
  id: string
  /** tab 条上显示的名字(可改名)。 */
  name: string
  /** false = 内置种子板块:用户可重排其中工具,但不可删除/改名。 */
  editable: boolean
  /** WPS 式命名子组(优先);给了就走分组面板渲染。 */
  groups?: ToolGroup[]
  /** 扁平工具 id 列表(legacy / 单板块 / 无分组);groups 缺省时用。 */
  tools?: string[]
}

/** 取板块的分组视图:有 groups 用之;否则把扁平 tools 包成一个无名组。 */
export function sectionGroups(s: ToolSection): ToolGroup[] {
  if (s.groups && s.groups.length) return s.groups
  return [{ id: s.id + '__g', name: '', tools: s.tools ?? [] }]
}

/** 通过 prop 提供的默认 Ribbon 布局。 */
export interface RibbonConfig {
  /** 作为 tab 展示的有序板块。 */
  sections: ToolSection[]
  /** 首次挂载激活的板块 id(缺省取 sections[0])。 */
  defaultSectionId?: string
}

/** 持久化的用户覆盖态(localStorage JSON),带版本号便于向前迁移。 */
export interface RibbonUserState {
  v: 1
  sections: ToolSection[]
  activeSectionId?: string
}

/** 工具 id 的静态元数据 —— 三壳 + 设置面板选择器共用。 */
export interface ToolMeta {
  id: string
  /** 设置面板选择器里显示的标签(工具栏实际标签可能动态不同)。 */
  label: string
  /** TOOLBAR_ICONS 的 key。 */
  icon: string
  /** 选择器里的分组(也用作默认 WPS 组名)。 */
  group: string
  /** WPS 面板里的默认大小(缺省 small)。 */
  size?: ToolSize
  /** 特性 prop 门控:对应 prop 关闭时,该工具从选择器与 Ribbon 隐藏。 */
  requires?: 'editable' | 'pivotTable' | 'conditionalFormat'
}

/**
 * 所有内置工具 id 的元数据清单。新增工具时在此登记一份(设置面板据此列出可选工具),
 * 并在三壳的 `builtinTool(id)` 里实现其行为。单测断言两者 id 集合一致,防漂移。
 */
export const TOOL_CATALOG: ToolMeta[] = [
  // —— 剪贴板 ——
  { id: 'paste', label: '粘贴', icon: 'paste', group: '剪贴板', size: 'large', requires: 'editable' },
  { id: 'format-painter', label: '格式刷', icon: 'format-painter', group: '剪贴板', size: 'small', requires: 'editable' },
  { id: 'copy', label: '复制', icon: 'copy', group: '剪贴板', size: 'small' },
  { id: 'cut', label: '剪切', icon: 'cut', group: '剪贴板', size: 'small', requires: 'editable' },
  // —— 字体(小按钮,排两行)——
  { id: 'font-name', label: '字体', icon: 'font', group: '字体', size: 'small', requires: 'editable' },
  { id: 'font-size', label: '字号', icon: 'font-size', group: '字体', size: 'small', requires: 'editable' },
  { id: 'font-grow', label: '增大字号', icon: 'font-grow', group: '字体', size: 'small', requires: 'editable' },
  { id: 'font-shrink', label: '减小字号', icon: 'font-shrink', group: '字体', size: 'small', requires: 'editable' },
  { id: 'bold', label: '加粗', icon: 'bold', group: '字体', size: 'small', requires: 'editable' },
  { id: 'italic', label: '斜体', icon: 'italic', group: '字体', size: 'small', requires: 'editable' },
  { id: 'underline', label: '下划线', icon: 'underline', group: '字体', size: 'small', requires: 'editable' },
  { id: 'strike', label: '删除线', icon: 'strike', group: '字体', size: 'small', requires: 'editable' },
  { id: 'borders', label: '框线', icon: 'borders', group: '字体', size: 'small', requires: 'editable' },
  { id: 'fill-color', label: '填充色', icon: 'fill-color', group: '字体', size: 'small', requires: 'editable' },
  { id: 'font-color', label: '字体颜色', icon: 'font-color', group: '字体', size: 'small', requires: 'editable' },
  { id: 'clear-format', label: '清除格式', icon: 'clear-format', group: '字体', size: 'small', requires: 'editable' },
  { id: 'clear', label: '清除', icon: 'clear-format', group: '编辑', size: 'small', requires: 'editable' },
  // —— 对齐 ——
  { id: 'align-top', label: '顶端对齐', icon: 'align-top', group: '对齐', size: 'small', requires: 'editable' },
  { id: 'align-middle', label: '垂直居中', icon: 'align-vmiddle', group: '对齐', size: 'small', requires: 'editable' },
  { id: 'align-bottom', label: '底端对齐', icon: 'align-bottom', group: '对齐', size: 'small', requires: 'editable' },
  { id: 'valign', label: '垂直对齐', icon: 'align-vmiddle', group: '对齐', size: 'small', requires: 'editable' },
  { id: 'indent-dec', label: '减少缩进', icon: 'indent-dec', group: '对齐', size: 'small', requires: 'editable' },
  { id: 'indent-inc', label: '增加缩进', icon: 'indent-inc', group: '对齐', size: 'small', requires: 'editable' },
  { id: 'wrap-text', label: '自动换行', icon: 'wrap-text', group: '对齐', size: 'small', requires: 'editable' },
  { id: 'align-left', label: '左对齐', icon: 'align-left', group: '对齐', size: 'small', requires: 'editable' },
  { id: 'align-center', label: '居中对齐', icon: 'align-center', group: '对齐', size: 'small', requires: 'editable' },
  { id: 'align-right', label: '右对齐', icon: 'align-right', group: '对齐', size: 'small', requires: 'editable' },
  { id: 'merge-cells', label: '合并', icon: 'merge', group: '对齐', size: 'small', requires: 'editable' },
  // —— 数字 ——
  { id: 'number-format', label: '数字格式', icon: 'number-format', group: '数字', size: 'small', requires: 'editable' },
  { id: 'currency', label: '货币', icon: 'currency', group: '数字', size: 'small', requires: 'editable' },
  { id: 'percent', label: '百分比', icon: 'percent', group: '数字', size: 'small', requires: 'editable' },
  { id: 'comma', label: '千分位', icon: 'comma', group: '数字', size: 'small', requires: 'editable' },
  { id: 'decimal-inc', label: '增加小数位', icon: 'decimal-inc', group: '数字', size: 'small', requires: 'editable' },
  { id: 'decimal-dec', label: '减少小数位', icon: 'decimal-dec', group: '数字', size: 'small', requires: 'editable' },
  // —— 数字(转换)——
  { id: 'convert', label: '转换', icon: 'convert', group: '数字', size: 'small', requires: 'editable' },
  // —— 样式 ——
  { id: 'conditional-format', label: '条件格式', icon: 'conditional-format', group: '样式', size: 'large', requires: 'conditionalFormat' },
  { id: 'table-styles', label: '表格样式', icon: 'table-styles', group: '样式', size: 'large', requires: 'editable' },
  { id: 'cell-styles', label: '单元格样式', icon: 'cell-styles', group: '样式', size: 'large', requires: 'editable' },
  // —— 单元格 ——
  { id: 'cells', label: '行和列', icon: 'cells', group: '单元格', size: 'large', requires: 'editable' },
  { id: 'fill', label: '填充', icon: 'fill', group: '编辑', size: 'large', requires: 'editable' },
  { id: 'flash-fill', label: '快速填充', icon: 'flash-fill', group: '编辑', size: 'small', requires: 'editable' },
  // —— 编辑 / 工具 ——
  { id: 'autosum', label: '求和', icon: 'autosum', group: '编辑', size: 'large', requires: 'editable' },
  { id: 'sort', label: '排序', icon: 'sort', group: '编辑', size: 'large' },
  { id: 'filter', label: '筛选', icon: 'filter', group: '编辑', size: 'large' },
  { id: 'clear-filter', label: '清除筛选', icon: 'clear-filter', group: '编辑', size: 'small' },
  { id: 'freeze', label: '冻结', icon: 'freeze', group: '编辑', size: 'large' },
  { id: 'find', label: '查找', icon: 'find', group: '编辑', size: 'large' },
  // —— 插入 ——
  { id: 'pivot-table', label: '透视表', icon: 'pivot-table', group: '插入', size: 'large', requires: 'pivotTable' },
  { id: 'image', label: '图片', icon: 'image', group: '插入', size: 'large', requires: 'editable' },
  { id: 'image-tools', label: '图片工具', icon: 'image-tools', group: '插入', size: 'large', requires: 'editable' },
  // —— 页面 ——
  { id: 'print-preview', label: '打印预览', icon: 'print-preview', group: '页面', size: 'large' },
  { id: 'page-setup', label: '页面设置', icon: 'page-setup', group: '页面', size: 'large', requires: 'editable' },
  { id: 'page-margins', label: '页边距', icon: 'page-margins', group: '页面', size: 'large', requires: 'editable' },
  { id: 'page-orientation', label: '纸张方向', icon: 'page-orientation', group: '页面', size: 'large', requires: 'editable' },
  { id: 'paper-size', label: '纸张大小', icon: 'paper-size', group: '页面', size: 'large', requires: 'editable' },
  { id: 'print-scale', label: '打印缩放', icon: 'print-scale', group: '页面', size: 'large', requires: 'editable' },
  { id: 'print-titles', label: '打印标题', icon: 'print-titles', group: '页面', size: 'small', requires: 'editable' },
  { id: 'print-gridlines', label: '打印网格线', icon: 'print-gridlines', group: '页面', size: 'small', requires: 'editable' },
  { id: 'print-headings', label: '打印行号列标', icon: 'print-headings', group: '页面', size: 'small', requires: 'editable' },
  { id: 'print-area', label: '打印区域', icon: 'print-area', group: '页面', size: 'small', requires: 'editable' },
  { id: 'page-breaks', label: '分页符', icon: 'page-breaks', group: '页面', size: 'small', requires: 'editable' },
  { id: 'background', label: '背景图片', icon: 'background', group: '页面', size: 'large', requires: 'editable' },
  // —— 公式 ——
  { id: 'fn-insert', label: '插入函数', icon: 'fx', group: '公式', size: 'large', requires: 'editable' },
  { id: 'fn-common', label: '常用', icon: 'function', group: '公式', size: 'large', requires: 'editable' },
  { id: 'fn-logical', label: '逻辑', icon: 'function', group: '公式', size: 'large', requires: 'editable' },
  { id: 'fn-text', label: '文本', icon: 'function', group: '公式', size: 'large', requires: 'editable' },
  { id: 'fn-datetime', label: '时间', icon: 'function', group: '公式', size: 'large', requires: 'editable' },
  { id: 'fn-lookup', label: '查找与引用', icon: 'function', group: '公式', size: 'large', requires: 'editable' },
  { id: 'fn-math', label: '数学和三角', icon: 'function', group: '公式', size: 'large', requires: 'editable' },
  { id: 'fn-more', label: '其他函数', icon: 'function', group: '公式', size: 'large', requires: 'editable' },
  { id: 'calc-options', label: '计算选项', icon: 'calc-options', group: '公式', size: 'small', requires: 'editable' },
  { id: 'recalc-workbook', label: '重算工作簿', icon: 'recalc', group: '公式', size: 'small', requires: 'editable' },
  { id: 'recalc-sheet', label: '计算工作表', icon: 'recalc', group: '公式', size: 'small', requires: 'editable' },
  // —— 数据 ——
  { id: 'reapply', label: '重新应用', icon: 'reapply', group: '数据', size: 'small' },
  { id: 'remove-duplicates', label: '重复项', icon: 'remove-duplicates', group: '数据', size: 'large', requires: 'editable' },
  { id: 'data-validation', label: '有效性', icon: 'data-validation', group: '数据', size: 'large', requires: 'editable' },
  { id: 'dropdown-list', label: '下拉列表', icon: 'dropdown-list', group: '数据', size: 'large', requires: 'editable' },
  { id: 'text-to-columns', label: '分列', icon: 'text-to-columns', group: '数据', size: 'large', requires: 'editable' },
  // —— 审阅 ——
  { id: 'comment', label: '批注', icon: 'comment', group: '审阅', size: 'large', requires: 'editable' },
  { id: 'comment-new', label: '新建批注', icon: 'comment-new', group: '审阅', size: 'large', requires: 'editable' },
  { id: 'comment-delete', label: '删除批注', icon: 'comment-delete', group: '审阅', size: 'large', requires: 'editable' },
  { id: 'comment-prev', label: '上一条', icon: 'comment-prev', group: '审阅', size: 'small' },
  { id: 'comment-next', label: '下一条', icon: 'comment-next', group: '审阅', size: 'small' },
  { id: 'comment-show', label: '显示', icon: 'comment-show', group: '审阅', size: 'small' },
  { id: 'cell-lock', label: '锁定单元格', icon: 'cell-lock', group: '审阅', size: 'large', requires: 'editable' },
  { id: 'allow-edit-ranges', label: '允许编辑区域', icon: 'allow-edit-ranges', group: '审阅', size: 'large', requires: 'editable' },
  { id: 'protect-sheet', label: '保护工作表', icon: 'protect-sheet', group: '审阅', size: 'large', requires: 'editable' },
  { id: 'protect-workbook', label: '保护工作簿', icon: 'protect-workbook', group: '审阅', size: 'large', requires: 'editable' },
  { id: 'share-workbook', label: '共享工作簿', icon: 'share-workbook', group: '审阅', size: 'large' },
  // —— 视图 ——
  { id: 'view-formula-bar', label: '编辑栏', icon: 'view-formula-bar', group: '视图', size: 'small' },
  { id: 'view-headers', label: '行号列标', icon: 'view-headers', group: '视图', size: 'small' },
  { id: 'view-gridlines', label: '网格线', icon: 'view-gridlines', group: '视图', size: 'small' },
  { id: 'view-taskpane', label: '任务窗格', icon: 'view-taskpane', group: '视图', size: 'small' },
  { id: 'zoom', label: '缩放', icon: 'zoom', group: '视图', size: 'small' },
  { id: 'template', label: '模板', icon: 'template', group: '视图', size: 'small' },
  { id: 'export', label: '导出', icon: 'export', group: '视图', size: 'large' },
]

/** 快速查表:id → ToolMeta。 */
export const TOOL_CATALOG_BY_ID: Record<string, ToolMeta> = Object.fromEntries(
  TOOL_CATALOG.map((t) => [t.id, t]),
)

/** 分隔线字面量。 */
export function isSeparatorId(id: string): boolean {
  return id === 'separator' || id === '|'
}

/** 换行字面量('/' 或 'rowbreak'):WPS 小按钮区强制换到第二行。 */
export function isRowBreakId(id: string): boolean {
  return id === '/' || id === 'rowbreak'
}

/** 旧扁平工具集(切回旧栏时用:显式传 `:toolbar` 数组)。 */
export const LEGACY_DEFAULT_TOOLS: string[] = ['find', 'filter', 'sort']

/**
 * 内置默认 Ribbon(WPS 式 7 选项卡分组布局)= **默认工具栏**(1.16.0):
 * 既不传 `ribbon` 也不传 `:toolbar`(数组)时启用。想切回旧扁平栏 → 显式 `:toolbar="['find','filter','sort']"`。
 * 三 demo 的 `DEMO_RIBBON` 即从此再导出,保证 demo 与库默认 1:1。
 */
export const DEFAULT_RIBBON: RibbonConfig = {
  sections: [
    { id: 'home', name: '开始', editable: true, groups: [
      { id: 'clip', name: '剪贴板', tools: ['paste', 'format-painter', 'copy', '/', 'cut'] },
      { id: 'font', name: '字体', tools: ['font-name', 'font-size', 'font-grow', 'font-shrink', '/', 'bold', 'italic', 'underline', 'strike', 'borders', 'fill-color', 'font-color', 'clear-format'] },
      { id: 'align', name: '对齐方式', tools: ['align-top', 'align-middle', 'align-bottom', 'indent-dec', 'indent-inc', 'wrap-text', '/', 'align-left', 'align-center', 'align-right', 'merge-cells'] },
      { id: 'num', name: '数字', tools: ['number-format', 'convert', '/', 'currency', 'percent', 'comma', 'decimal-inc', 'decimal-dec'] },
      { id: 'style', name: '样式', tools: ['conditional-format', 'table-styles', 'cell-styles'] },
      { id: 'cell', name: '单元格', tools: ['cells'] },
      { id: 'edit', name: '编辑', tools: ['fill', 'flash-fill', 'autosum', 'sort', 'filter', 'freeze', 'clear', 'find'] },
    ] },
    { id: 'insert', name: '插入', editable: true, groups: [
      { id: 'table', name: '表格', tools: ['pivot-table'] },
      { id: 'illus', name: '插图', tools: ['image', 'image-tools'] },
    ] },
    { id: 'page', name: '页面', editable: true, groups: [
      { id: 'printgrp', name: '打印', tools: ['print-preview'] },
      { id: 'pagesetup', name: '页面设置', tools: ['page-margins', 'page-orientation', 'paper-size', 'print-scale', '/', 'print-area', 'print-titles', 'page-setup'] },
      { id: 'printopts', name: '打印选项', tools: ['print-gridlines', '/', 'print-headings'] },
      { id: 'pagebreak', name: '分页', tools: ['page-breaks'] },
      { id: 'pagebg', name: '背景', tools: ['background'] },
      { id: 'pagebeautify', name: '美化', tools: ['table-styles'] },
      { id: 'pageout', name: '输出', tools: ['export'] },
    ] },
    { id: 'formula', name: '公式', editable: true, groups: [
      { id: 'func', name: '函数库', tools: ['fn-insert', 'autosum', 'fn-common', 'fn-logical', 'fn-text', 'fn-datetime', 'fn-lookup', 'fn-math', 'fn-more'] },
      { id: 'calc', name: '计算', tools: ['calc-options', '/', 'recalc-workbook', 'recalc-sheet'] },
    ] },
    { id: 'data', name: '数据', editable: true, groups: [
      { id: 'pivot', name: '数据透视表', tools: ['pivot-table'] },
      { id: 'sortfilter', name: '排序和筛选', tools: ['sort', 'filter', '/', 'clear-filter', 'reapply'] },
      { id: 'datatools', name: '数据工具', tools: ['remove-duplicates', 'data-validation', 'dropdown-list', '/', 'text-to-columns', 'fill'] },
    ] },
    { id: 'review', name: '审阅', editable: true, groups: [
      { id: 'rev', name: '批注', tools: ['comment-new', 'comment-delete', 'comment-prev', 'comment-next', '/', 'comment-show'] },
      { id: 'protect', name: '保护', tools: ['cell-lock', '/', 'allow-edit-ranges', 'protect-sheet', 'protect-workbook', 'share-workbook'] },
    ] },
    { id: 'view', name: '视图', editable: true, groups: [
      { id: 'show', name: '显示', tools: ['view-formula-bar', 'view-headers', '/', 'view-gridlines', 'view-taskpane'] },
      { id: 'window', name: '窗口', tools: ['freeze'] },
      { id: 'zoomg', name: '显示比例', tools: ['zoom'] },
      { id: 'misc', name: '其它', tools: ['template'] },
    ] },
  ],
  defaultSectionId: 'home',
}

/**
 * 当前是否为 Ribbon 模式(决定是否显示齿轮设置 + 并入持久化用户态)。
 *  - `ribbon===false` 或 `toolbar===false` → 否(隐藏)。
 *  - `ribbon` 为对象 → 是(自定义布局)。
 *  - `toolbar` 是数组 → 否(legacy 扁平栏)。
 *  - 其余(都没显式给 / `toolbar===true`)→ 是(内置默认 Ribbon)。
 */
export function isRibbonMode(ribbon?: RibbonConfig | false, toolbar?: boolean | Array<string | ToolbarItem>): boolean {
  if (ribbon === false || toolbar === false) return false
  if (ribbon && typeof ribbon === 'object') return true
  if (Array.isArray(toolbar)) return false
  return true
}

/** resolveRibbon 的输入(壳把已知 prop + 持久化态传进来)。 */
export interface ResolveRibbonInput {
  /** `ribbon` prop:RibbonConfig 给默认布局,false 隐藏,undefined 走 legacy。 */
  ribbon?: RibbonConfig | false
  /** 旧 `:toolbar` prop:boolean | (string|ToolbarItem)[] | undefined。 */
  toolbar?: boolean | Array<string | ToolbarItem>
  /** 持久化用户覆盖态(Phase 3 传入;Phase 1 为 null)。 */
  userState?: RibbonUserState | null
}

/** resolveRibbon 的输出。 */
export interface ResolvedRibbonLayout {
  /** 最终板块;null = 完全不渲染 Ribbon(toolbar===false 或 ribbon===false)。 */
  sections: ToolSection[] | null
  /** 激活板块 id。 */
  activeSectionId: string
  /** 合成 id → 原始自定义 ToolbarItem(来自 legacy toolbar 数组里的内联对象)。 */
  customItems: Record<string, ToolbarItem>
  /** true = 隐藏 tab 条(单板块 / legacy),视觉等同旧扁平工具栏。 */
  singleSection: boolean
  /** true = Ribbon 模式(自定义或内置默认布局);false = legacy 扁平 / 隐藏。齿轮设置 + 持久化据此。 */
  ribbonMode: boolean
}

/** 合法 id 集合(TOOL_CATALOG + 分隔线 + 给定的自定义/合成 id)。 */
export function isKnownToolId(id: string, extra?: Set<string>): boolean {
  return isSeparatorId(id) || id in TOOL_CATALOG_BY_ID || !!extra?.has(id)
}

/**
 * 把 legacy `:toolbar` 数组解析成 { tools: string[](含合成 id), customItems }。
 * 字符串原样保留;内联 ToolbarItem 对象分配合成 id `__custom_N` 并入 customItems。
 */
function resolveLegacyTools(entries: Array<string | ToolbarItem>): {
  tools: string[]
  customItems: Record<string, ToolbarItem>
} {
  const tools: string[] = []
  const customItems: Record<string, ToolbarItem> = {}
  let n = 0
  for (const e of entries) {
    if (typeof e === 'string') {
      tools.push(e)
    } else {
      const id = e.id && !(e.id in customItems) ? e.id : `__custom_${n++}`
      customItems[id] = e
      tools.push(id)
    }
  }
  return { tools, customItems }
}

/**
 * 用持久化用户态覆盖基础板块。
 *  - 用户态存在 → 用它的 sections(用户一旦改就权威),但:
 *      · 丢弃引用了未知工具 id 的项(库升级删了某工具后不残留)
 *      · 基础里缺失的**不可编辑种子板块**回注到末尾(库升级新增锁定板块仍出现)
 *  - 用户态为空 → 原样返回 base。
 */
export function mergeUserState(
  base: ToolSection[],
  userState: RibbonUserState | null | undefined,
  extraIds?: Set<string>,
): { sections: ToolSection[]; activeSectionId?: string } {
  if (!userState || !Array.isArray(userState.sections) || userState.sections.length === 0) {
    return { sections: base }
  }
  const sections = userState.sections.map((s) => ({
    ...s,
    ...(s.tools ? { tools: s.tools.filter((t) => isKnownToolId(t, extraIds)) } : {}),
    ...(s.groups ? { groups: s.groups.map((g) => ({ ...g, tools: g.tools.filter((t) => isKnownToolId(t, extraIds)) })) } : {}),
  }))
  // 回注 base 里缺失的锁定种子板块(按 base 顺序补到末尾)
  const present = new Set(sections.map((s) => s.id))
  for (const b of base) {
    if (!b.editable && !present.has(b.id)) sections.push(b)
  }
  return { sections, activeSectionId: userState.activeSectionId }
}

/**
 * 纯函数:解析最终 Ribbon 布局。
 *
 * 优先级:
 *  1. ribbon === false 或 toolbar === false → 不渲染。
 *  2. ribbon 为 RibbonConfig → 作默认布局(base)。
 *  3. `:toolbar` 是**数组** → 单板块 legacy 扁平栏(切回旧栏的方式)。
 *  4. 其余(都没显式给 / toolbar===true)→ **内置默认 Ribbon**(DEFAULT_RIBBON,1.16.0 起的默认)。
 *  最后叠加持久化用户态(mergeUserState)。
 *  singleSection = 最终板块数 ≤ 1(隐藏 tab 条,像素级对齐旧工具栏)。
 */
export function resolveRibbon(input: ResolveRibbonInput): ResolvedRibbonLayout {
  const { ribbon, toolbar, userState } = input

  // 1. 显式隐藏
  if (ribbon === false || toolbar === false) {
    return { sections: null, activeSectionId: '', customItems: {}, singleSection: true, ribbonMode: false }
  }

  let base: ToolSection[]
  let customItems: Record<string, ToolbarItem> = {}
  let baseDefaultActive: string | undefined

  if (ribbon && typeof ribbon === 'object') {
    // 2. ribbon prop 布局
    base = ribbon.sections
    baseDefaultActive = ribbon.defaultSectionId
  } else if (Array.isArray(toolbar)) {
    // 3. legacy toolbar 数组 → 单个不可编辑板块。legacy 路径**不并入持久化用户态**
    //    (用户态是"工具板块"特性的产物;legacy 扁平栏切回时要保持原样)
    const resolved = resolveLegacyTools(toolbar)
    customItems = resolved.customItems
    base = [{ id: '__legacy', name: '工具', editable: false, tools: resolved.tools }]
    return { sections: base, activeSectionId: '__legacy', customItems, singleSection: true, ribbonMode: false }
  } else {
    // 4. 默认:内置 WPS 式 Ribbon(1.17.0 起)。并入持久化用户态,可在设置面板定制。
    base = DEFAULT_RIBBON.sections
    baseDefaultActive = DEFAULT_RIBBON.defaultSectionId
  }

  if (base.length === 0) {
    return { sections: null, activeSectionId: '', customItems, singleSection: true, ribbonMode: false }
  }

  const extraIds = new Set(Object.keys(customItems))
  const merged = mergeUserState(base, userState, extraIds)
  const sections = merged.sections

  // 激活板块:用户态 > ribbon.defaultSectionId > 首个
  const validActive = (id?: string) => !!id && sections.some((s) => s.id === id)
  const activeSectionId = validActive(merged.activeSectionId)
    ? merged.activeSectionId!
    : validActive(baseDefaultActive)
      ? baseDefaultActive!
      : sections[0].id

  return { sections, activeSectionId, customItems, singleSection: sections.length <= 1, ribbonMode: true }
}
