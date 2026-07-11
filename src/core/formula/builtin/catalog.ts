/**
 * 函数分类 + 参数元数据(中性,供「插入函数」对话框 + 公式选项卡分类下拉用)。
 * 分类只覆盖**我们实现的**函数(见 functions.ts FUNCTIONS);财务类无函数故省略。
 */
import { FUNCTION_SIGNATURES, FUNCTION_NAMES } from './functions'

export interface FunctionCategory {
  key: string
  name: string
  fns: string[]
}

/**
 * WPS/Excel 式分类(仅列我们支持的函数)。「常用」是精选子集;其余 7 类的并集覆盖全部函数(单测锁)。
 * WPS「其他函数」= 统计 + 信息 两类(下拉里分组头展示)。
 */
export const FUNCTION_CATEGORIES: FunctionCategory[] = [
  { key: 'common', name: '常用', fns: ['SUM', 'AVERAGE', 'COUNT', 'IF', 'MAX', 'MIN', 'VLOOKUP', 'ROUND', 'CONCAT', 'TODAY', 'LEN', 'IFERROR'] },
  { key: 'logical', name: '逻辑', fns: ['IF', 'IFS', 'IFERROR', 'IFNA', 'AND', 'OR', 'NOT', 'XOR', 'TRUE', 'FALSE'] },
  { key: 'text', name: '文本', fns: ['CONCAT', 'CONCATENATE', 'TEXT', 'LEN', 'LEFT', 'RIGHT', 'MID', 'UPPER', 'LOWER', 'PROPER', 'TRIM', 'REPT', 'EXACT', 'SUBSTITUTE', 'FIND', 'SEARCH', 'VALUE'] },
  { key: 'datetime', name: '日期与时间', fns: ['TODAY', 'NOW', 'DATE', 'YEAR', 'MONTH', 'DAY', 'WEEKDAY', 'DAYS'] },
  { key: 'lookup', name: '查找与引用', fns: ['VLOOKUP', 'HLOOKUP', 'INDEX', 'MATCH', 'CHOOSE', 'ROWS', 'COLUMNS'] },
  { key: 'math', name: '数学和三角', fns: ['SUM', 'PRODUCT', 'SUMPRODUCT', 'SUMIF', 'ROUND', 'ROUNDUP', 'ROUNDDOWN', 'TRUNC', 'ABS', 'INT', 'MOD', 'SQRT', 'POWER', 'SIGN', 'CEILING', 'FLOOR'] },
  { key: 'stat', name: '统计', fns: ['AVERAGE', 'AVERAGEIF', 'COUNT', 'COUNTA', 'COUNTBLANK', 'COUNTIF', 'MAX', 'MIN'] },
  { key: 'info', name: '信息', fns: ['ISNUMBER', 'ISTEXT', 'ISBLANK', 'ISLOGICAL', 'ISERROR', 'ISNA', 'ISEVEN', 'ISODD', 'NA'] },
]

/** 除「常用」外各分类的并集(应 ⊇ 全部函数;单测锁"无孤儿函数")。 */
export const ALL_CATEGORIZED_FNS: string[] = Array.from(
  new Set(FUNCTION_CATEGORIES.filter((c) => c.key !== 'common').flatMap((c) => c.fns)),
).sort()

export interface FunctionArg {
  /** 参数名(占位/标签,如 数值1 / 条件 / [基数]) */
  label: string
  optional: boolean
}
export interface FunctionMeta {
  name: string
  /** 完整签名串(如 SUM(数值1, 数值2, …)) */
  signature: string
  args: FunctionArg[]
  /** 末参可重复(…) */
  variadic: boolean
}

/**
 * 解析签名串 `NAME(a, b, [c], …)` → 参数列表 + 是否可变参。
 * `[..]`=可选;`…`/`...`=可变参标记(不计入 args);无签名 → 通用 1 参 + 可变。
 */
export function parseSignature(name: string): { args: FunctionArg[]; variadic: boolean } {
  const sig = FUNCTION_SIGNATURES[name]
  if (!sig) return { args: [{ label: '参数1', optional: false }], variadic: true }
  const l = sig.indexOf('(')
  const r = sig.lastIndexOf(')')
  const inner = l >= 0 && r > l ? sig.slice(l + 1, r).trim() : ''
  if (!inner) return { args: [], variadic: false }
  const parts = inner.split(',').map((s) => s.trim()).filter(Boolean)
  const args: FunctionArg[] = []
  let variadic = false
  for (const p of parts) {
    if (p === '…' || p === '...') { variadic = true; continue }
    const optional = p.startsWith('[') && p.endsWith(']')
    args.push({ label: optional ? p.slice(1, -1) : p, optional })
  }
  return { args, variadic }
}

/** 取一个函数的完整元数据(名/签名/参数/可变参)。 */
export function functionMeta(name: string): FunctionMeta {
  const { args, variadic } = parseSignature(name)
  return { name, signature: FUNCTION_SIGNATURES[name] ?? `${name}(…)`, args, variadic }
}

export { FUNCTION_NAMES }
