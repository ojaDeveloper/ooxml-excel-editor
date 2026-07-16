/**
 * 查找引擎(框架无关,纯模型层)。1.16.1 —— WPS「查找和替换」深化。
 * 支持:范围(工作表/工作簿)、方向(按行/按列)、查找范围(值/公式/批注)、通配符(* ? ~)、
 * 区分大小写、单元格匹配。产出跨表命中列表(带 sheet 下标 + 显示值),供导航 + 「全部查找」结果表用。
 * 匹配文本来源全部走模型层 getCellText / cell.formula / cell.comment,因此对**非活动表**也能搜(工作簿范围)。
 */
import type { WorkbookModel, CellModel, SheetModel } from '../model/types'
import { getCellText } from '../model/data-access'

export type FindScope = 'sheet' | 'workbook'
export type FindDirection = 'row' | 'col'
export type FindLookIn = 'value' | 'formula' | 'comment'

export interface FindOptions {
  query: string
  matchCase: boolean
  /** 单元格匹配:整格等于(而非包含) */
  wholeCell: boolean
  /** 通配符:* 任意多字符、? 任意单字符、~ 转义 */
  wildcard: boolean
  scope: FindScope
  direction: FindDirection
  lookIn: FindLookIn
}

export interface FindHit {
  sheet: number
  row: number
  col: number
  /** 该格显示值(结果表展示用,总是取格式化文本,不随 lookIn 变) */
  value: string
}

function escapeRegExpChar(c: string): string {
  return /[.*+?^${}()|[\]\\]/.test(c) ? '\\' + c : c
}

/** 通配符串 → 正则源串(* → .*,? → .,~x → 字面 x)。 */
function wildcardToRegexSource(q: string): string {
  let out = ''
  for (let i = 0; i < q.length; i++) {
    const c = q[i]
    if (c === '~' && i + 1 < q.length && (q[i + 1] === '*' || q[i + 1] === '?' || q[i + 1] === '~')) {
      out += escapeRegExpChar(q[++i])
      continue
    }
    if (c === '*') { out += '.*'; continue }
    if (c === '?') { out += '.'; continue }
    out += escapeRegExpChar(c)
  }
  return out
}

/** 依选项构造单串匹配谓词;query 为空返回 null。 */
export function buildMatcher(o: Pick<FindOptions, 'query' | 'matchCase' | 'wholeCell' | 'wildcard'>): ((text: string) => boolean) | null {
  if (!o.query) return null
  const flags = o.matchCase ? '' : 'i'
  if (o.wildcard) {
    const body = wildcardToRegexSource(o.query)
    const re = new RegExp(o.wholeCell ? `^${body}$` : body, flags)
    return (t) => re.test(t)
  }
  const q = o.matchCase ? o.query : o.query.toLowerCase()
  if (o.wholeCell) return (t) => (o.matchCase ? t : t.toLowerCase()) === q
  return (t) => (o.matchCase ? t : t.toLowerCase()).includes(q)
}

/** 某格喂给匹配器的文本(按 lookIn):值=显示文本,公式=`=公式`(非公式格回退显示文本),批注=comment。 */
export function cellMatchText(sheet: SheetModel, cell: CellModel, lookIn: FindLookIn, date1904: boolean): string {
  if (lookIn === 'comment') return cell.comment ?? ''
  if (lookIn === 'formula' && cell.type === 'formula' && cell.formula) return '=' + cell.formula
  return getCellText(sheet, cell.row, cell.col, date1904)
}

function sortHits(hits: FindHit[], direction: FindDirection): void {
  hits.sort((a, b) =>
    a.sheet - b.sheet ||
    (direction === 'col' ? a.col - b.col || a.row - b.row : a.row - b.row || a.col - b.col),
  )
}

/**
 * 在工作簿里搜索命中。scope='sheet' 只搜 activeSheet;'workbook' 搜全部表。
 * 命中按 sheet 下标、再按方向(按行/按列)排序。
 */
export function searchWorkbook(wb: WorkbookModel, activeSheet: number, o: FindOptions): FindHit[] {
  const match = buildMatcher(o)
  if (!match) return []
  const date1904 = wb.date1904 ?? false
  const sheetIdxs = o.scope === 'workbook' ? wb.sheets.map((_, i) => i) : [activeSheet]
  const hits: FindHit[] = []
  for (const si of sheetIdxs) {
    const sheet = wb.sheets[si]
    if (!sheet) continue
    for (const cell of sheet.cells.values()) {
      if (cell.type === 'empty') continue
      const text = cellMatchText(sheet, cell, o.lookIn, date1904)
      if (!text) continue
      if (match(text)) hits.push({ sheet: si, row: cell.row, col: cell.col, value: getCellText(sheet, cell.row, cell.col, date1904) })
    }
  }
  sortHits(hits, o.direction)
  return hits
}
