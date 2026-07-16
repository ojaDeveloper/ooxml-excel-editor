/**
 * 自动筛选「条件筛选」引擎(框架无关,纯函数,可单测)。1.16.0
 *
 * 在原有"按值筛选"(去重值复选)之上补 WPS 的条件筛选:
 *  - 数字筛选:等于/不等于/大于/大于等于/小于/小于等于/介于/不介于
 *  - 文本筛选:等于/不等于/包含/不包含/开头是/结尾是
 *  - 日期筛选:等于/之前/之后/介于(操作数为日期序列 ms)
 *  - 前十项:最大/最小 N 项 或 百分比
 *  - 高于平均值 / 低于平均值
 * top10/平均 依赖整列数值 → 由 `resolveDynamicCondition` 折算成一个具体的数字比较,再逐格 `matchesCondition`。
 */

export type FilterColType = 'number' | 'text' | 'date'

export type NumOp = 'eq' | 'ne' | 'gt' | 'ge' | 'lt' | 'le' | 'between' | 'notBetween'
export type TextOp = 'eq' | 'ne' | 'contains' | 'notContains' | 'startsWith' | 'endsWith'
export type DateOp = 'eq' | 'before' | 'after' | 'between'

export type FilterCondition =
  | { type: 'number'; op: NumOp; a: number; b?: number }
  | { type: 'text'; op: TextOp; s: string }
  | { type: 'date'; op: DateOp; a: number; b?: number } // a/b = 日期 ms(1970 纪元)
  | { type: 'top10'; bottom: boolean; percent: boolean; n: number }
  | { type: 'aboveAvg' }
  | { type: 'belowAvg' }

/** 一格喂进引擎的三元:显示文本 + 数值(无则 null) + 日期 ms(无则 null)。 */
export interface FilterCellValue {
  text: string
  num: number | null
  dateMs: number | null
}

export const NUM_OP_LABELS: Record<NumOp, string> = {
  eq: '等于', ne: '不等于', gt: '大于', ge: '大于或等于', lt: '小于', le: '小于或等于', between: '介于', notBetween: '不介于',
}
export const TEXT_OP_LABELS: Record<TextOp, string> = {
  eq: '等于', ne: '不等于', contains: '包含', notContains: '不包含', startsWith: '开头是', endsWith: '结尾是',
}
export const DATE_OP_LABELS: Record<DateOp, string> = {
  eq: '等于', before: '早于', after: '晚于', between: '介于',
}

const NUM_RE = /^-?\d+(\.\d+)?$/

/** 从一组显示文本推断列的数据类型(多数派)。 */
export function inferFilterColType(texts: string[]): FilterColType {
  let num = 0, date = 0, total = 0
  for (const t of texts) {
    const s = t.trim()
    if (!s || s === '(空白)') continue
    total++
    if (NUM_RE.test(s.replace(/,/g, ''))) num++
    else if (!isNaN(Date.parse(s))) date++
  }
  if (!total) return 'text'
  if (num / total >= 0.6) return 'number'
  if (date / total >= 0.6) return 'date'
  return 'text'
}

/**
 * 把动态条件(前十项/高于低于平均)折算成一个具体的数字比较(依整列数值)。
 * 其余条件原样返回。columnNums = 该列所有数据行的数值(已过滤 null)。
 */
export function resolveDynamicCondition(cond: FilterCondition, columnNums: number[]): FilterCondition {
  if (cond.type === 'aboveAvg' || cond.type === 'belowAvg') {
    if (!columnNums.length) return { type: 'number', op: cond.type === 'aboveAvg' ? 'gt' : 'lt', a: 0 }
    const avg = columnNums.reduce((s, n) => s + n, 0) / columnNums.length
    return { type: 'number', op: cond.type === 'aboveAvg' ? 'gt' : 'lt', a: avg }
  }
  if (cond.type === 'top10') {
    if (!columnNums.length) return { type: 'number', op: 'ge', a: 0 }
    const sorted = [...columnNums].sort((x, y) => y - x) // 降序
    const count = cond.percent
      ? Math.max(1, Math.ceil((cond.n / 100) * sorted.length))
      : Math.min(cond.n, sorted.length)
    if (cond.bottom) {
      const threshold = sorted[sorted.length - count] // 第 count 小
      return { type: 'number', op: 'le', a: threshold }
    }
    const threshold = sorted[count - 1] // 第 count 大
    return { type: 'number', op: 'ge', a: threshold }
  }
  return cond
}

/** 逐格判定是否通过条件(cond 已经过 resolveDynamicCondition)。 */
export function matchesCondition(cond: FilterCondition, cell: FilterCellValue): boolean {
  switch (cond.type) {
    case 'number': {
      const n = cell.num
      if (n === null) return false
      const { op, a, b } = cond
      switch (op) {
        case 'eq': return n === a
        case 'ne': return n !== a
        case 'gt': return n > a
        case 'ge': return n >= a
        case 'lt': return n < a
        case 'le': return n <= a
        case 'between': return b !== undefined && n >= Math.min(a, b) && n <= Math.max(a, b)
        case 'notBetween': return b !== undefined && (n < Math.min(a, b) || n > Math.max(a, b))
      }
      return true
    }
    case 'text': {
      const t = cell.text.toLowerCase()
      const s = cond.s.toLowerCase()
      switch (cond.op) {
        case 'eq': return t === s
        case 'ne': return t !== s
        case 'contains': return t.includes(s)
        case 'notContains': return !t.includes(s)
        case 'startsWith': return t.startsWith(s)
        case 'endsWith': return t.endsWith(s)
      }
      return true
    }
    case 'date': {
      const d = cell.dateMs
      if (d === null) return false
      const { op, a, b } = cond
      switch (op) {
        case 'eq': return sameDay(d, a)
        case 'before': return d < a
        case 'after': return d > a
        case 'between': return b !== undefined && d >= Math.min(a, b) && d <= Math.max(a, b)
      }
      return true
    }
    // 动态类型理论上已被 resolveDynamicCondition 折算掉;兜底放行
    default: return true
  }
}

function sameDay(a: number, b: number): boolean {
  const da = new Date(a), db = new Date(b)
  return da.getFullYear() === db.getFullYear() && da.getMonth() === db.getMonth() && da.getDate() === db.getDate()
}
