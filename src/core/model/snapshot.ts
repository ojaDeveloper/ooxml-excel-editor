/**
 * CellSnapshot —— 单元格的"前后完整快照"(编辑事件载荷 + 查询 API 的统一底层结构)。
 * 复用读层单一真相源:getCell + getCellStyle + cellDisplayText,不另写取值/格式逻辑。
 *
 * 字段语义:
 * - cell:    底层 CellModel 的克隆(含 type/raw/formula/rich/hyperlink/comment/styleId),整个结构都给出。
 * - style:   解析后的 CellStyle(由 styleId 解引用)。
 * - raw:     原始存值(cell.raw);公式格里 = 缓存结果。
 * - computed:有效计算值(当前 = raw;E4 接公式引擎后,引擎结果也写回 raw,故仍 = raw)。
 * - text:    显示文本(cellDisplayText,与渲染所见一致)。
 * - editText: 可编辑串(用户在编辑器/公式栏里改的字符串):公式 → '='+formula、数值 → 原始数字串、
 *            布尔 → TRUE/FALSE、其余(日期/字符串/富文本)→ 显示文本。区别于 text(text 是格式化结果)。
 */
import type { CellModel, CellStyle, SheetModel } from './types'
import { cellKey } from './types'
import type { CellValue } from './data-access'
import { cellDisplayText, getCellStyle } from './data-access'

export interface CellSnapshot {
  row: number
  col: number
  cell: CellModel | null
  style: CellStyle | undefined
  raw: CellValue
  computed: CellValue
  text: string
  editText: string
}

/** 深克隆 CellModel(raw 的 Date / rich 数组都拷,避免前后快照共享引用) */
export function cloneCell(c: CellModel): CellModel {
  if (!(c.raw instanceof Date) && !c.rich) return { ...c }
  return {
    ...c,
    raw: c.raw instanceof Date ? new Date(c.raw.getTime()) : c.raw,
    rich: c.rich ? c.rich.map((r) => ({ ...r, font: r.font ? { ...r.font } : undefined })) : undefined,
  }
}

export function buildCellSnapshot(sheet: SheetModel, row: number, col: number, date1904: boolean): CellSnapshot {
  const live = sheet.cells.get(cellKey(row, col))
  const style = getCellStyle(sheet, row, col)
  const raw = live && live.type !== 'empty' ? live.raw : null
  const text = cellDisplayText(live, style, date1904)
  // 可编辑串:公式 → '='+formula(容错:formula 可能已带前导 '=',如用户输入/程序化插入,避免出现 '==')、
  // 数值 → 原始数字串(不带货币/千分位,免被当文本)、布尔 → TRUE/FALSE、其余 → 显示文本。规则与 getCellEditString 同源。
  const editText = live?.formula
    ? (live.formula[0] === '=' ? live.formula : '=' + live.formula)
    : typeof raw === 'number'
      ? String(raw)
      : typeof raw === 'boolean'
        ? raw ? 'TRUE' : 'FALSE'
        : text
  return {
    row,
    col,
    cell: live ? cloneCell(live) : null,
    style,
    raw,
    computed: raw, // 当前 = raw;E4 引擎结果也写回 raw,语义不变
    text,
    editText,
  }
}
