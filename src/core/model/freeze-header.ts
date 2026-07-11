/**
 * 「冻结表头」智能识别(WPS 冻结 ▾ 的「冻结表头」)——纯函数,框架无关、可单测。
 *
 * 启发式(与 WPS 观感一致):从顶部扫,找到**第一行「所有表列都填满」的行**作为表头,
 * 连同其上方的标题行一起冻结(返回要冻结的行数 = 表头行索引 + 1)。
 *  - 样例:第1行标题(合并,模型里仅 A1 有值 → 填充数低)+ 第2行表头(各列全满)+ 数据 → 冻前 2 行。
 *  - 无标题(表头即首行)→ 冻 1 行。空表 / 找不到满行 → 兜底冻 1 行。
 * 合并的标题行因覆盖格在模型里无独立值,填充数天然偏低而被跳过,符合预期。
 */
import type { SheetModel } from './types'
import { cellKey } from './types'

const MAX_SCAN_ROWS = 50
const MAX_SCAN_COLS = 100

export function detectHeaderFreezeRows(sheet: SheetModel): number {
  const rows = Math.min(sheet.dimension.rows, MAX_SCAN_ROWS)
  const cols = Math.min(sheet.dimension.cols, MAX_SCAN_COLS)
  if (rows <= 0 || cols <= 0) return 1

  // 合并区的**覆盖格**(非左上锚点)不计入填充 —— 否则整宽合并的标题行会被误判为"满行"、抢在表头前。
  const covered = new Set<string>()
  for (const m of sheet.merges ?? []) {
    for (let r = m.top; r <= m.bottom; r++)
      for (let c = m.left; c <= m.right; c++)
        if (r !== m.top || c !== m.left) covered.add(cellKey(r, c))
  }

  const fill: number[] = new Array(rows).fill(0)
  let width = 0
  for (let r = 0; r < rows; r++) {
    let cnt = 0
    for (let c = 0; c < cols; c++) {
      if (covered.has(cellKey(r, c))) continue
      const cell = sheet.cells.get(cellKey(r, c))
      if (cell && cell.type !== 'empty') cnt++
    }
    fill[r] = cnt
    if (cnt > width) width = cnt
  }
  if (width === 0) return 1 // 空表兜底

  for (let r = 0; r < rows; r++) {
    if (fill[r] >= width) return r + 1 // 第一行达到最大填充宽度 = 表头,连上方标题一起冻
  }
  return 1
}
